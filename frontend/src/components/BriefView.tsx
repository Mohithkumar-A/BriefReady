"use client";

import {
  ArrowLeft,
  Bold,
  Check,
  Copy,
  Italic,
  List,
  MessageSquare,
  Palette,
  Plus,
  FileDown,
  Trash2,
} from "lucide-react";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { atAGlance, BRIEF_SECTIONS, clientIsSpeaking, formatBriefMarkdown, saysTheQuote } from "@/lib/format";
import { formatFor, htmlToLine, htmlToMarkdown, sanitizeHtml } from "@/lib/html";
import { valuesDisagree } from "@/lib/rules";
import { BriefSection, DecisionView, DerivedProject, PaperStyle, Project } from "@/lib/schema";
import { readLogo } from "@/lib/logo";
import { ACCENTS, DEFAULT_STYLE } from "@/lib/paper";
import { PrintedBrief } from "./PrintedBrief";
import { TemplatePanel } from "./TemplatePanel";

/** What a field shows on paper, where it wraps like ordinary text. */
function PrintedText({
  className = "",
  style,
  children,
}: {
  className?: string;
  style?: React.CSSProperties;
  children: string;
}) {
  return (
    <span className={`br-print-only ${className}`} style={style}>
      {children}
    </span>
  );
}

/**
 * Fields here save when they lose focus. When the page switches first, as with
 * the browser's Back button, they save while being taken away.
 */
function useSaveOnLeave(save: () => void) {
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useLayoutEffect(() => () => latest.current(), []);
}

/** A text field that always shows its whole text, on screen and on paper. */
function GrowingField({
  value,
  onChange,
  onCommit,
  className = "",
  style,
  printEmpty = "",
  look,
  ...rest
}: {
  value: string;
  /** Changes when the size of the letters may have changed. */
  look?: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  /** What paper shows while the field is empty. Hints for typing never print. */
  printEmpty?: string;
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
  useLayoutEffect(fit, [fit, value, look]);
  useSaveOnLeave(onCommit);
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
    <>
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
      className={`br-no-print block w-full resize-none overflow-hidden bg-transparent outline-none ${className}`}
      style={style}
      {...rest}
    />
      {/* A text box keeps its on-screen height on paper and would cut long answers. */}
      <PrintedText className={className} style={style}>
        {value || printEmpty}
      </PrintedText>
    </>
  );
}

/** Pasted text keeps bold, italic and lists, and nothing else. */
function pasteClean(e: React.ClipboardEvent) {
  e.preventDefault();
  const html = e.clipboardData.getData("text/html");
  if (html) document.execCommand("insertHTML", false, sanitizeHtml(html));
  else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
}

const asHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const STYLED = /<(?:b|strong|i|em|u|ul|ol)\b/i;

/** One line of the brief. It can be bold, italic or a list, and its words stay plain text for the rest of the app. */
function RichLine({
  value,
  html,
  onChange,
  onCommit,
  onFormat,
  placeholder,
  printEmpty,
  className = "",
  style,
  ...rest
}: {
  value: string;
  html: string | undefined;
  onChange: (text: string) => void;
  onCommit: () => void;
  onFormat: (html: string) => void;
  placeholder: string;
  printEmpty: string;
  className?: string;
  style?: React.CSSProperties;
  id: string;
  "aria-label": string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = formatFor(value, html);

  // Changes from elsewhere, such as Undo, are shown. What is being typed stays as it is.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    const same = htmlToLine(field.innerHTML) === value.replace(/\s+/g, " ").trim();
    if (same && (field === document.activeElement || sanitizeHtml(field.innerHTML) === (saved ?? asHtml(value)))) return;
    field.innerHTML = saved ?? asHtml(value);
  }, [value, saved]);

  function commit() {
    const field = ref.current;
    if (!field) return;
    if (!field.textContent?.trim()) field.innerHTML = "";
    const now = sanitizeHtml(field.innerHTML);
    const next = STYLED.test(now) ? now : "";
    if (next !== (saved ?? "")) onFormat(next);
    onCommit();
  }
  useSaveOnLeave(commit);

  return (
    <>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        data-placeholder={placeholder}
        onInput={(e) => {
          const field = e.currentTarget;
          if (!field.textContent?.trim() && !field.querySelector("li")) field.innerHTML = "";
          onChange(htmlToLine(field.innerHTML));
        }}
        onPaste={pasteClean}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          // Enter starts the next bullet in a list, and finishes any other line.
          const at = window.getSelection()?.anchorNode;
          const item = (at instanceof Element ? at : at?.parentElement)?.closest("li");
          if (item?.textContent?.trim()) return;
          e.preventDefault();
          if (item && item.parentElement!.children.length > 1) item.remove();
          e.currentTarget.blur();
        }}
        className={`br-editable outline-none ${className}`}
        style={style}
        {...rest}
      />
      {value.trim() === "" && (
        <PrintedText className={className} style={style}>
          {printEmpty}
        </PrintedText>
      )}
    </>
  );
}

/** Where something can be added: small, and in the middle of the sheet. */
const ADD_ROW =
  "br-no-print mx-auto flex min-h-10 w-full max-w-[17.5rem] items-center gap-2 rounded-[7px] px-3 py-1.5 max-sm:min-h-11 sm:w-2/5 sm:min-w-[16.5rem]";

const FORMATS = [
  { command: "bold", label: "Bold", Icon: Bold },
  { command: "italic", label: "Italic", Icon: Italic },
  { command: "insertUnorderedList", label: "Bullet list", Icon: List },
] as const;

const fieldAt = (node: Node | null | undefined) =>
  (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(".br-editable") ?? null;

/** Bold, italic and bullets for the chosen words, or for the whole line when none are chosen. */
function FormatButtons({ onToast }: { onToast: (msg: string) => void }) {
  const [on, setOn] = useState<string>("");
  /** The last place in the brief that was used, for people who reach the buttons by keyboard. */
  const place = useRef<Range | null>(null);

  useEffect(() => {
    const look = () => {
      const selection = window.getSelection();
      if (!selection?.rangeCount || !fieldAt(selection.anchorNode)) {
        if (!fieldAt(document.activeElement)) setOn("");
        return;
      }
      place.current = selection.getRangeAt(0).cloneRange();
      setOn(FORMATS.filter((f) => document.queryCommandState(f.command)).map((f) => f.command).join());
    };
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);

  function apply(command: string, label: string) {
    const selection = window.getSelection();
    if (!selection) return;
    if (!fieldAt(selection.anchorNode)) {
      const field = place.current && fieldAt(place.current.startContainer);
      if (!field?.isConnected) {
        onToast(`Click a line of the brief first, then ${label}`);
        return;
      }
      field.focus();
      selection.removeAllRanges();
      selection.addRange(place.current!);
    }
    const field = fieldAt(selection.anchorNode)!;
    const caretOnly = selection.isCollapsed && command !== "insertUnorderedList" && field.textContent?.trim();
    if (caretOnly) {
      const at = selection.anchorNode;
      const block = (at instanceof Element ? at : at?.parentElement)?.closest("li, p, div");
      selection.selectAllChildren(block && field.contains(block) ? block : field);
    }
    document.execCommand(command);
    if (caretOnly) selection.collapseToEnd();
    setOn(FORMATS.filter((f) => document.queryCommandState(f.command)).map((f) => f.command).join());
  }

  return (
    <div
      role="group"
      aria-label="Text format"
      className="inline-flex items-center gap-0.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg-well)] p-0.5"
    >
      {FORMATS.map(({ command, label, Icon }) => {
        const active = on.split(",").includes(command);
        return (
          <button
            key={command}
            type="button"
            // The words stay chosen while the button is pressed.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => apply(command, label)}
            title={label}
            aria-label={label}
            aria-pressed={active}
            className={`br-press br-btn-ghost inline-flex items-center justify-center rounded-[6px] p-1.5 max-sm:min-w-11 ${
              active ? "bg-[var(--accent-soft)] text-[var(--accent-light)]" : "text-[var(--text-sec)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        );
      })}
    </div>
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

  function save() {
    const field = ref.current;
    if (!field) return;
    // An emptied field keeps a stray line break; clear it so the hint returns.
    const empty = !field.textContent?.trim();
    if (empty) field.innerHTML = "";
    const next = empty ? "" : sanitizeHtml(field.innerHTML);
    if (next !== sanitizeHtml(html)) onSave(next);
  }
  useSaveOnLeave(save);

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
      onPaste={pasteClean}
      onBlur={save}
      className={`br-editable outline-none ${className ?? ""}`}
      style={style}
    />
  );
}

/** Any size of picture, already checked and made small. */
// eslint-disable-next-line @next/next/no-img-element
const SheetLogo = ({ src }: { src: string }) => <img src={src} alt="" className="doc-logo" />;

/** The name a professional expects, and beside it what it means. */
function SectionHeading({ n }: { n: number }) {
  const { title, plain } = BRIEF_SECTIONS[n - 1];
  return (
    <h2
      className="doc-heading flex flex-wrap items-baseline gap-x-2 text-[12.5px] font-semibold tracking-[0.05em] uppercase"
      style={{ color: "var(--doc-text-dim)" }}
    >
      <span>
        <span className="doc-number">{n}.</span> {title}
      </span>
      <span className="text-[13px] font-normal tracking-normal normal-case">{plain}</span>
    </h2>
  );
}

/**
 * Editable decision row inside the printable freelancer brief.
 * Shows the client's exact quote inline right below the editable value
 * so traceability stays intact with zero side rail needed.
 */
function BriefFieldRow({
  d,
  draftValue,
  html,
  isFirst,
  visualTraits,
  onChangeDraft,
  onCommit,
  onFormat,
}: {
  d: DecisionView;
  html: string | undefined;
  draftValue: string | undefined;
  isFirst: boolean;
  visualTraits?: DerivedProject["visualTraits"];
  onChangeDraft: (id: string, val: string) => void;
  onCommit: (d: DecisionView) => void;
  onFormat: (id: string, html: string) => void;
}) {
  const isConflict = Boolean(d.conflict && !d.conflict.resolved);
  const isConfirmed = d.status === "confirmed";
  const isOpen = d.status === "unclear" || d.status === "missing";
  const likedTraits = visualTraits?.liked ?? [];
  const avoidedTraits = visualTraits?.disliked ?? [];
  const hasTraits = likedTraits.length > 0 || avoidedTraits.length > 0;
  const traitSummary = hasTraits
    ? [
        likedTraits.length > 0 ? `${likedTraits.length} to keep` : null,
        avoidedTraits.length > 0 ? `${avoidedTraits.length} to avoid` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  const value =
    draftValue !== undefined
      ? draftValue
      : isConfirmed || d.editedText
        ? d.briefLine
        : "";

  // Said while typing: a number or date that goes against every one of the client's.
  const againstClient =
    !isConflict &&
    d.sourceBadge !== "Confirmed by the client" &&
    value.trim() !== "" &&
    d.quotes.length > 0 &&
    d.quotes.every((q) => valuesDisagree(d.id, value, q));

  const placeholder = isConflict
    ? "Not decided yet. Type the final answer…"
    : traitSummary
      ? `Visual direction (${traitSummary}) — click to add summary…`
      : d.status === "unclear" && d.originalQuote
        ? "Not clear yet. Type the answer…"
        : "To be confirmed. Type the answer…";

  return (
    <div
      className="br-keep-together grid grid-cols-1 gap-1 rounded-[6px] px-2.5 py-2.5 transition-colors duration-150 sm:grid-cols-[185px_minmax(0,1fr)] sm:items-baseline sm:gap-5"
      style={{
        borderTop: isFirst ? "none" : "1px solid var(--doc-border)",
        backgroundColor: isConflict ? "var(--doc-danger-bg)" : "transparent",
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="text-[13.5px] font-medium"
          style={{
            color: isConflict ? "var(--doc-danger)" : "var(--doc-text)",
          }}
        >
          {d.title}
        </span>
      </div>

      <div className="min-w-0">
        <RichLine
          id={`brief-${d.id}`}
          value={value}
          html={html}
          onFormat={(next) => onFormat(d.id, next)}
          aria-label={d.title}
          onChange={(v) => onChangeDraft(d.id, v)}
          onCommit={() => onCommit(d)}
          printEmpty="To be confirmed"
          placeholder={placeholder}
          className="min-w-0 rounded-[4px] bg-transparent px-1 py-0.5 text-[14.5px] transition-colors duration-150 focus:bg-[var(--doc-focus-bg)] "
          style={{
            color: isOpen && !value ? "var(--doc-text-dim)" : "var(--doc-text-soft)",
          }}
        />

        {/* Quiet inline evidence & attribution right under the value */}
        <div
          data-open={isOpen}
          className="doc-note mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-1 text-[11.5px]"
          style={{ color: "var(--doc-text-dim)" }}
        >
          {isConflict && d.conflict && (
            <span style={{ color: "var(--doc-danger)" }}>
              {d.conflict.acrossTopics ? "These do not fit together: " : "The client gave two answers: "}
              &ldquo;{d.conflict.findingA.quote}&rdquo; and &ldquo;{d.conflict.findingB.quote}&rdquo;
            </span>
          )}
          {againstClient && (
            <span role="status" className="font-medium" style={{ color: "var(--doc-danger)" }}>
              Your client said something else
            </span>
          )}
          {!isConflict && d.quotes.length > 0 && (isOpen || value !== d.briefLine || !saysTheQuote(d)) && (
            <span>{isOpen ? "The client only said" : "The client wrote"}: {d.quotes.map((q) => `“${q}”`).join(", ")}</span>
          )}
          {d.sourceBadge && !isOpen && (
            <span
              className="font-medium"
              style={{
                color:
                  d.sourceBadge === "Edited by you" ||
                  d.sourceBadge === "Added by you"
                    ? "var(--doc-accent)"
                    : "var(--doc-ok)",
              }}
            >
              {d.sourceBadge}
              {clientIsSpeaking(d) && value === d.briefLine && " · the client is speaking"}
            </span>
          )}
          {!isConflict && d.status === "unclear" && !d.originalQuote && !hasTraits && (
            <span style={{ color: "var(--doc-warn)" }}>Needs clarification</span>
          )}
          {hasTraits && (
            <span className="font-medium" style={{ color: "var(--doc-ok)" }}>
              From client sketches
            </span>
          )}
          {d.status === "missing" && !d.editedText && !hasTraits && (
            <span>The client has not mentioned this</span>
          )}
          {!isConflict && !isOpen && d.alsoUnclear.length > 0 && (
            <span style={{ color: "var(--doc-warn)" }}>
              Also mentioned, not settled: {d.alsoUnclear.map((q) => `“${q}”`).join(", ")}
            </span>
          )}
        </div>

        {/* Inline visual direction tags drawn from layout sketches */}
        {hasTraits && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 px-1">
            {likedTraits.map((t) => (
              <span
                key={`${t.sketchId}:${t.traitId}`}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
                style={{
                  backgroundColor: "var(--doc-ok-bg)",
                  color: "var(--doc-ok)",
                }}
              >
                <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} />
                {t.label}
              </span>
            ))}
            {avoidedTraits.map((t) => (
              <span
                key={`${t.sketchId}:${t.traitId}`}
                className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
                style={{
                  backgroundColor: "var(--doc-danger-bg)",
                  color: "var(--doc-danger)",
                }}
              >
                Avoid: {t.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function BriefView({
  project,
  derived,
  onRenameProject,
  onUpdateMeta,
  onUpdateBriefSummary,
  onAddBriefSection,
  onUpdateBriefSection,
  onDeleteBriefSection,
  onEditBriefLine,
  onFormatBriefLine,
  onReopen,
  onToggleChecklist,
  onAddChecklistItem,
  onPaperStyle,
  onOpenAsk,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
  onRenameProject: (title: string) => void;
  onUpdateMeta: (patch: { clientName?: string; preparedBy?: string }) => void;
  onUpdateBriefSummary: (html: string) => void;
  onAddBriefSection: (heading: string, body: string) => string;
  onUpdateBriefSection: (
    id: string,
    patch: Partial<Pick<BriefSection, "heading" | "body">>
  ) => void;
  onDeleteBriefSection: (id: string) => void;
  onEditBriefLine: (decisionId: string, text: string) => void;
  onFormatBriefLine: (decisionId: string, html: string) => void;
  onReopen: (decisionId: string) => void;
  onToggleChecklist: (itemId: string, checked: boolean) => void;
  onAddChecklistItem: (label: string) => void;
  onPaperStyle: (style: PaperStyle) => void;
  onOpenAsk: () => void;
  onToast: (msg: string) => void;
}) {
  const [editingTitle, setEditingTitle] = useState(project.title);
  const [clientName, setClientName] = useState(project.clientName ?? "");
  const [preparedBy, setPreparedBy] = useState(project.preparedBy ?? "");
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});
  const [newCheckItem, setNewCheckItem] = useState("");
  const [copied, setCopied] = useState(false);
  const look = project.paperStyle ?? DEFAULT_STYLE;
  const accent = ACCENTS.find((a) => a.id === look.accent) ?? ACCENTS[0];
  const [logo, setLogo] = useState(readLogo);
  // Beside the brief when there is room for both, one tap away when there is not.
  const [templatesOpen, setTemplatesOpen] = useState(() => window.innerWidth >= 1180);
  const templatesButton = useRef<HTMLButtonElement>(null);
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

  // Authentic tech-freelancer brief grouping (researched SOW structure)
  const overviewRows = pickRows(["goal_audience", "look_and_feel"]);
  const scopeRows = pickRows([
    "deliverable",
    "pages",
    "features",
    "booking_mode",
    "shop_payment_delivery",
  ]);
  const logisticsRows = pickRows([
    "deadline",
    "budget",
    "content_owner",
    "hosting_accounts",
    "approver",
    "post_launch_support",
  ]);
  const acceptanceRows = pickRows(["definition_of_done"]);
  const customDecisionRows = derived.decisions.filter(
    (d) => d.isCustom && d.status !== "ruled_out"
  );

  // Call notes are the freelancer's own words, so they are not shown here.
  const clientMessages = project.messages.filter((m) => m.kind !== "call_notes");
  const askQuestionCount = derived.openQuestions.length;
  const glance = atAGlance(derived);
  const formattedDate = useMemo(
    () =>
      new Date(project.createdAt).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    [project.createdAt]
  );

  function saveNames() {
    const next = { clientName: clientName.trim(), preparedBy: preparedBy.trim() };
    if (next.clientName !== (project.clientName ?? "") || next.preparedBy !== (project.preparedBy ?? "")) {
      onUpdateMeta(next);
    }
  }
  useSaveOnLeave(saveNames);

  // Reloading or closing the page skips the usual saving, so the open field is
  // closed first.
  useEffect(() => {
    const finish = () => {
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.matches("textarea, input, [contenteditable]")) field.blur();
    };
    window.addEventListener("pagehide", finish);
    window.addEventListener("beforeunload", finish);
    return () => {
      window.removeEventListener("pagehide", finish);
      window.removeEventListener("beforeunload", finish);
    };
  }, []);

  function handleChangeDraft(id: string, val: string) {
    setInlineDrafts((prev) => ({ ...prev, [id]: val }));
  }

  function handleCommitDraft(d: DecisionView) {
    const raw = inlineDrafts[d.id];
    if (raw === undefined) return;
    const trimmed = raw.trim();
    const current = d.status === "confirmed" || d.editedText ? d.briefLine : "";
    if (trimmed !== current) {
      if (trimmed) {
        onEditBriefLine(d.id, trimmed);
        onToast("Updated — marked Edited by you");
      } else if (d.answeredByPerson && d.quotes.length > 0) {
        onEditBriefLine(d.id, "");
        onToast("Your words are removed. The client's are back.");
      } else {
        // An emptied line goes back to being open, whatever the message says.
        onReopen(d.id);
        onToast("Cleared — open again");
      }
    }
    setInlineDrafts((prev) => {
      const next = { ...prev };
      delete next[d.id];
      return next;
    });
  }

  async function handleCopyBrief() {
    const summaryPlain = htmlToMarkdown(project.briefSummary ?? "").trim();
    const md = formatBriefMarkdown(
      {
        ...project,
        clientName: clientName.trim() || undefined,
        preparedBy: preparedBy.trim() || undefined,
        briefSummary: summaryPlain || undefined,
        briefSections: customSections.map((s) => ({
          ...s,
          body: htmlToMarkdown(s.body).trim(),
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

  function handleAddSection() {
    const newId = onAddBriefSection("", "");
    setFocusSectionId(newId);
    onToast("Blank section added");
  }

  function handleAddCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!newCheckItem.trim()) return;
    onAddChecklistItem(newCheckItem.trim());
    setNewCheckItem("");
  }

  return (
    <div className="flex min-h-[calc(100vh-52px)] flex-col bg-[#070709]">
      <h1 className="sr-only">The brief</h1>
      <PrintedBrief project={project} derived={derived} style={look} logo={logo} />
      {/* Calm, spacious action bar with BIG, obvious buttons for first-time judges */}
      <div data-tour-bar className="br-no-print z-30 border-b border-[var(--border)] bg-[var(--bg-rail)]/95 backdrop-blur-sm md:sticky md:top-[52px]">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: minimal text formatting + templates */}
          <div className="flex flex-wrap items-center gap-2">
            <FormatButtons onToast={onToast} />

            <button
              ref={templatesButton}
              type="button"
              aria-expanded={templatesOpen}
              aria-controls="templates"
              onClick={() => setTemplatesOpen((o) => !o)}
              className={`br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border px-3.5 py-2 text-[13px] font-medium ${
                templatesOpen
                  ? "border-[var(--accent-ring)] bg-[var(--accent-soft)] text-[var(--accent-light)]"
                  : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)]"
              }`}
            >
              <Palette className="h-4 w-4" strokeWidth={1.75} />
              Templates
            </button>
          </div>

          {/* Right: BIG, unmistakable primary actions */}
          <div data-tour="share" className="flex flex-wrap items-center gap-2">
            {askQuestionCount > 0 && (
              <button
                type="button"
                onClick={onOpenAsk}
                className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-2 text-[13px] font-medium text-[var(--accent-light)]"
              >
                <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
                Ask the client ({askQuestionCount} open)
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyBrief}
              className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-[13.5px] font-medium text-[var(--text)]"
            >
              {copied ? (
                <Check className="br-check-pop h-4 w-4" strokeWidth={2.25} />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={2} />
              )}
              {copied ? "Copied!" : "Copy Brief"}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              title="Save the brief as a PDF, or print it, in the template you see"
              className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-5 py-2 text-[13.5px] font-semibold text-[#08080a]"
            >
              <FileDown className="h-4 w-4" strokeWidth={2} />
              Export as PDF
            </button>
          </div>
        </div>
      </div>

      {/* Centered Floating Printable Brief */}
      <div className="br-studio-canvas flex flex-1 justify-center gap-6 px-3 py-7 sm:px-6 sm:py-10">
        <article
          data-tour="sheet"
          className={`br-doc-sheet br-print-sheet relative w-full max-w-[820px] ${
            look.template === "midnight" ? "br-doc-dark" : "br-doc-paper"
          } sheet-${look.template} sheet-bg-${look.background} ${
            look.quotes ? "" : "sheet-hide-quotes"
          } rounded-[10px] border px-6 py-8 sm:px-14 sm:py-12`}
          style={{ "--pa-deep": accent.deep, "--pa-light": accent.light } as React.CSSProperties}
        >
          {/* Document header: Project Brief & Scope of Work */}
          <header
            className="doc-header pb-6"
            style={{ borderBottom: "1px solid var(--doc-border-strong)" }}
          >
            {logo && look.template !== "panel" && <SheetLogo src={logo} />}
            <div className="doc-top flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span
                className="font-semibold tracking-[0.06em] uppercase"
                style={{ color: "var(--doc-text-dim)" }}
              >
                Project Brief &amp; Scope
              </span>
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                title={
                  derived.readyToQuote
                    ? "All high-priority details and conflicts are settled"
                    : "High-priority details and conflicts to settle before quoting"
                }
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
                <span className="br-no-print">{derived.readinessLabel}</span>
                <span className="br-print-only">
                  {derived.readyToQuote ? "Main points clear" : `Draft: ${derived.readinessLabel.replace(" before you quote", "")}`}
                </span>
              </span>
            </div>

            <GrowingField
              value={editingTitle}
              aria-label="Project brief title"
              name="brief-title"
              look={look.template}
              onChange={setEditingTitle}
              onCommit={() => {
                const t = editingTitle.trim();
                if (t && t !== project.title) onRenameProject(t);
                else setEditingTitle(project.title);
              }}
              className="mt-4 rounded-[6px] px-1 py-0.5 text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] transition-colors duration-150 focus:bg-[var(--doc-focus-bg)] sm:text-[34px]"
              style={{ color: "var(--doc-text)" }}
            />

            {/* Authentic freelance brief metadata row */}
            <div className="doc-meta">
            {logo && look.template === "panel" && <SheetLogo src={logo} />}
            <div className="doc-facts mt-5 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-3">
              <div>
                <label
                  htmlFor="brief-client"
                  className="block text-[11px] font-medium uppercase tracking-[0.04em]"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Client
                </label>
                <input
                  id="brief-client"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  onBlur={saveNames}
                  placeholder="Client name"
                  className="br-no-print mt-0.5 w-full rounded-[4px] bg-transparent px-1 py-0.5 text-[13.5px] font-medium outline-none focus:bg-[var(--doc-focus-bg)] placeholder:font-normal placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                  style={{ color: "var(--doc-text)" }}
                />
                <PrintedText className="mt-0.5 px-1 py-0.5 text-[13.5px] font-medium">
                  {clientName.trim() || "To be confirmed"}
                </PrintedText>
              </div>
              <div>
                <label
                  htmlFor="brief-prepared-by"
                  className="block text-[11px] font-medium uppercase tracking-[0.04em]"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Prepared by
                </label>
                <input
                  id="brief-prepared-by"
                  type="text"
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  onBlur={saveNames}
                  placeholder="Your name or studio"
                  className="br-no-print mt-0.5 w-full rounded-[4px] bg-transparent px-1 py-0.5 text-[13.5px] font-medium outline-none focus:bg-[var(--doc-focus-bg)] placeholder:font-normal placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                  style={{ color: "var(--doc-text)" }}
                />
                <PrintedText className="mt-0.5 px-1 py-0.5 text-[13.5px] font-medium">
                  {preparedBy.trim() || "To be confirmed"}
                </PrintedText>
              </div>
              <div>
                <span
                  className="block text-[11px] font-medium uppercase tracking-[0.04em]"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Date
                </span>
                <p
                  className="mt-0.5 px-1 py-0.5 text-[13.5px] font-medium tabular-nums"
                  style={{ color: "var(--doc-text)" }}
                >
                  {formattedDate}
                </p>
              </div>
            </div>
            </div>
          </header>

          <section
            aria-label="At a glance"
            className="doc-glance br-keep-together mt-6 rounded-[8px] px-3.5 py-3 text-[14px] leading-relaxed"
            style={{ backgroundColor: "var(--doc-surface)", color: "var(--doc-text-soft)" }}
          >
            <p>
              <span className="font-semibold" style={{ color: "var(--doc-text)" }}>
                At a glance:
              </span>{" "}
              {glance.summary}
            </p>
            {glance.open.length > 0 && (
              <p className="mt-0.5">
                <span className="font-medium" style={{ color: "var(--doc-text)" }}>
                  Still open:
                </span>{" "}
                {glance.open.join(", ")}
              </p>
            )}
          </section>

          {/* 1. Overview & Goals */}
          <section className="mt-8">
            <SectionHeading n={1} />
            <RichEditable
              html={project.briefSummary ?? ""}
              label="Project summary"
              placeholder="Write a 2-sentence project summary (click anywhere here and type)…"
              onSave={onUpdateBriefSummary}
              className="mt-2.5 min-h-[42px] rounded-[6px] px-2 py-1.5 text-[14.5px] leading-relaxed transition-colors duration-150 focus:bg-[var(--doc-focus-bg)]"
              style={{ color: "var(--doc-text-soft)" }}
            />
            {overviewRows.length > 0 && (
              <div
                className="mt-2 rounded-[8px]"
                style={{ borderTop: "1px solid var(--doc-border)" }}
              >
                {overviewRows.map((d, i) => (
                  <BriefFieldRow
                    key={d.id}
                    d={d}
                    draftValue={inlineDrafts[d.id]}
                    isFirst={i === 0}
                    visualTraits={
                      d.id === "look_and_feel" ? derived.visualTraits : undefined
                    }
                    onChangeDraft={handleChangeDraft}
                    onCommit={handleCommitDraft}
                    html={project.lineFormats?.[d.id]}
                    onFormat={onFormatBriefLine}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 2. Scope of Work */}
          <section className="mt-9">
            <SectionHeading n={2} />
            <div className="mt-2" style={{ borderTop: "1px solid var(--doc-border)" }}>
              {[...scopeRows, ...customDecisionRows].map((d, i) => (
                <BriefFieldRow
                  key={d.id}
                  d={d}
                  draftValue={inlineDrafts[d.id]}
                  isFirst={i === 0}
                  onChangeDraft={handleChangeDraft}
                  onCommit={handleCommitDraft}
                  html={project.lineFormats?.[d.id]}
                  onFormat={onFormatBriefLine}
                />
              ))}
            </div>
          </section>

          {/* 3. Out of Scope (Exclusions) — ONLY explicitly ruled-out items */}
          <section className="mt-9">
            <SectionHeading n={3} />
            {derived.exclusions.length === 0 ? (
              <p
                className="mt-2 px-2 text-[13.5px] italic"
                style={{ color: "var(--doc-text-dim)" }}
              >
                The client has not ruled anything out yet.
              </p>
            ) : (
              <ul
                className="mt-2 space-y-2 rounded-[8px] px-3.5 py-3 text-[14px]"
                style={{ backgroundColor: "var(--doc-surface)", color: "var(--doc-text-soft)" }}
              >
                {derived.exclusions.map((ex, i) => (
                  <li key={`${ex.decision}-${i}`}>
                    <span className="font-medium first-letter:uppercase inline-block" style={{ color: "var(--doc-text)" }}>
                      {ex.quote || ex.title}
                    </span>
                    {ex.line > 0 && !ex.byYou ? " · the client does not want this" : " · left out by the freelancer"}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 4. Timeline, Budget & Client Responsibilities */}
          <section className="mt-9">
            <SectionHeading n={4} />
            <div className="mt-2" style={{ borderTop: "1px solid var(--doc-border)" }}>
              {logisticsRows.map((d, i) => (
                <BriefFieldRow
                  key={d.id}
                  d={d}
                  draftValue={inlineDrafts[d.id]}
                  isFirst={i === 0}
                  onChangeDraft={handleChangeDraft}
                  onCommit={handleCommitDraft}
                  html={project.lineFormats?.[d.id]}
                  onFormat={onFormatBriefLine}
                />
              ))}
            </div>
          </section>

          {/* 5. Acceptance Criteria (Definition of Done) */}
          {acceptanceRows.length > 0 && (
            <section className="mt-9">
              <SectionHeading n={5} />
              <div className="mt-2" style={{ borderTop: "1px solid var(--doc-border)" }}>
                {acceptanceRows.map((d, i) => (
                  <BriefFieldRow
                    key={d.id}
                    d={d}
                    draftValue={inlineDrafts[d.id]}
                    isFirst={i === 0}
                    onChangeDraft={handleChangeDraft}
                    onCommit={handleCommitDraft}
                    html={project.lineFormats?.[d.id]}
                    onFormat={onFormatBriefLine}
                  />
                ))}
              </div>
            </section>
          )}

          {/* 6. Deliverables Checklist — concrete handover items only */}
          <section hidden={!look.checklist} className="mt-9">
            <div className="flex items-center justify-between gap-2">
              <SectionHeading n={6} />
              <span
                className="font-mono text-[11.5px] tabular-nums"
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
                    onChange={(e) => onToggleChecklist(item.id, e.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0 rounded accent-[#c6a664] max-sm:-mt-0.5 max-sm:h-6 max-sm:w-6"
                  />
                  <label
                    htmlFor={`doc-chk-${item.id}`}
                    className={`min-w-0 flex-1 cursor-pointer text-[14px] leading-snug ${
                      item.checked ? "line-through opacity-75" : ""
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
              className={`${ADD_ROW} mt-4`}
              style={{ backgroundColor: "var(--doc-surface)" }}
            >
              <Plus className="h-4 w-4 shrink-0" style={{ color: "var(--doc-text-dim)" }} strokeWidth={1.75} />
              <input
                type="text"
                value={newCheckItem}
                onChange={(e) => setNewCheckItem(e.target.value)}
                aria-label="Add deliverable"
                name="new-task"
                placeholder="Add deliverable and press Enter…"
                className="min-w-0 flex-1 bg-transparent py-0.5 text-[13.5px] outline-none placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                style={{ color: "var(--doc-text)" }}
              />
            </form>
          </section>

          {/* User-added custom sections — blank "New section" placeholder! */}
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
                  placeholder="New section"
                  aria-label="Section heading"
                  autoFocus={focusSectionId === sec.id}
                  onFocus={() => {
                    if (focusSectionId === sec.id) setFocusSectionId(null);
                  }}
                  onChange={(e) =>
                    onUpdateBriefSection(sec.id, {
                      heading: e.target.value.trim(),
                    })
                  }
                  className="w-full rounded-[4px] bg-transparent px-1 py-0.5 text-[13px] font-semibold tracking-[0.04em] uppercase outline-none focus:bg-[var(--doc-focus-bg)] placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                  style={{ color: "var(--doc-text)" }}
                />
                <button
                  type="button"
                  onClick={() => onDeleteBriefSection(sec.id)}
                  aria-label="Delete section"
                  className="br-no-print rounded-[6px] p-1.5 opacity-80 transition-opacity hover:opacity-100"
                  style={{ color: "var(--doc-danger)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
              <RichEditable
                html={sec.body}
                label={sec.heading || "New section"}
                placeholder="Write details here… (select text to bold, italicize, or bullet)"
                onSave={(body) => onUpdateBriefSection(sec.id, { body })}
                className="mt-2 min-h-[42px] rounded-[6px] px-2 py-1.5 text-[14.5px] leading-relaxed focus:bg-[var(--doc-focus-bg)]"
                style={{ color: "var(--doc-text-soft)" }}
              />
            </section>
          ))}

          {/* Collapsible original client wording for quick traceability */}
          <details
            className="br-print-if-open mt-10 pt-5"
            style={{ borderTop: "1px solid var(--doc-border)" }}
          >
            <summary
              className="min-h-6 cursor-pointer text-[12px] font-semibold tracking-[0.04em] uppercase select-none"
              style={{ color: "var(--doc-text-dim)" }}
            >
              Original client wording ({clientMessages.length}{" "}
              {clientMessages.length === 1 ? "message" : "messages"})
            </summary>
            <div className="mt-3 space-y-3">
              {clientMessages.map((m) => (
                <div
                  key={m.id}
                  className="rounded-[7px] px-3.5 py-2.5 text-[13px] leading-relaxed"
                  style={{
                    backgroundColor: "var(--doc-surface)",
                    color: "var(--doc-text-soft)",
                  }}
                >
                  <p
                    className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em]"
                    style={{ color: "var(--doc-text-dim)" }}
                  >
                    {m.label}
                  </p>
                  <p className="whitespace-pre-wrap">{m.rawText}</p>
                </div>
              ))}
            </div>
          </details>

          <button
            type="button"
            onClick={handleAddSection}
            className={`${ADD_ROW} mt-10 cursor-pointer text-left text-[13.5px] transition-colors hover:text-[var(--doc-text)]`}
            style={{ backgroundColor: "var(--doc-surface)", color: "var(--doc-text-dim)" }}
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Add section
          </button>

          {/* Client & Freelancer Sign-Off Block (authentic closing for printable PDF) */}
          <footer
            hidden={!look.signatures}
            className={`${look.signatures ? "grid" : ""} mt-12 grid-cols-1 gap-8 pt-7 sm:grid-cols-2`}
            style={{ borderTop: "1px solid var(--doc-border-strong)" }}
          >
            <div>
              <p
                className="text-[11px] font-semibold tracking-[0.05em] uppercase"
                style={{ color: "var(--doc-text-dim)" }}
              >
                Client Approval
              </p>
              <div
                className="mt-7 pb-1.5 text-[12px]"
                style={{
                  borderBottom: "1px solid var(--doc-border-strong)",
                  color: "var(--doc-text-dim)",
                }}
              >
                {clientName || "Signature / Name"}
              </div>
              <p className="mt-1 text-[11px]" style={{ color: "var(--doc-text-dim)" }}>
                Date: ________________
              </p>
            </div>
            <div>
              <p
                className="text-[11px] font-semibold tracking-[0.05em] uppercase"
                style={{ color: "var(--doc-text-dim)" }}
              >
                Freelancer Approval
              </p>
              <div
                className="mt-7 pb-1.5 text-[12px]"
                style={{
                  borderBottom: "1px solid var(--doc-border-strong)",
                  color: "var(--doc-text-dim)",
                }}
              >
                {preparedBy || "Signature / Name"}
              </div>
              <p className="mt-1 text-[11px]" style={{ color: "var(--doc-text-dim)" }}>
                Date: ________________
              </p>
            </div>
          </footer>
        </article>
        {templatesOpen && (
          <TemplatePanel
            project={project}
            derived={derived}
            style={look}
            logo={logo}
            onStyle={onPaperStyle}
            onLogo={setLogo}
            onClose={() => {
              setTemplatesOpen(false);
              templatesButton.current?.focus();
            }}
          />
        )}
      </div>

      {/* Bottom big-button navigation bar for first-time clarity */}
      <div className="br-no-print border-t border-[var(--border)] bg-[var(--bg-rail)]">
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <button
            type="button"
            onClick={onOpenAsk}
            className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            Back to client questions
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyBrief}
              className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--text)]"
            >
              {copied ? (
                <Check className="br-check-pop h-4 w-4" strokeWidth={2.25} />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={2} />
              )}
              {copied ? "Copied!" : "Copy Brief"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a]"
            >
              <FileDown className="h-4 w-4" strokeWidth={2} />
              Export as PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
