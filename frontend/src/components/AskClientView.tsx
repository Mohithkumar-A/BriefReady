"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  Link2,
  MessageSquare,
  Phone,
  Printer,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import React, { useMemo, useRef, useState } from "react";
import { notesForPoints, Reading } from "@/lib/api";
import { Spinner, WaitLines } from "./ui";
import { Walkthrough } from "./Walkthrough";
import {
  buildEscalationPlan,
  CallItem,
  clientQuestions,
  formatDecisionQuestion,
  QuickItem,
} from "@/lib/ask-plan";
import { isReversedRange, todayIso, withCurrency } from "@/lib/answers";
import { readDraft, useDraft, writeDraft } from "@/lib/drafts";
import { detectSensitiveData, sensitiveNotice } from "@/lib/rules";
import { ConflictRecord, DecisionView, DerivedProject, Project } from "@/lib/schema";
import { sketchesFor } from "@/lib/sketches";
import { ClientQuestion } from "@/lib/wire";
import { useWording } from "./useWording";

type Stage = "send" | "reply" | "call";

interface ReplySnapshot {
  findingIds: Set<string>;
  confirmedIds: Set<string>;
  linkIds: string[];
  source: "reply" | "link";
}

interface CallSnapshot {
  openCount: number;
  confirmedCount: number;
}

interface CallDraft {
  value: string;
  extra?: string;
}

interface CallUpdateSummary {
  fieldsSaved: number;
  matchedExtraLines: number;
  remarksAdded: number;
}

const CHOICE_OPTIONS: Record<string, Array<{ label: string; value: string }>> = {
  hosting_accounts: [
    { label: "Yes, both", value: "The client already has both" },
    { label: "Domain only", value: "The client has a web address but no hosting" },
    { label: "No, set both up", value: "I set both up" },
  ],
  post_launch_support: [
    { label: "Yes, include upkeep", value: "Upkeep is included" },
    { label: "Handover + training", value: "Handover with a short training" },
    { label: "No support", value: "No ongoing support" },
  ],
  booking_mode: [
    { label: "Request form", value: "A simple request form" },
    { label: "Live calendar", value: "A live calendar with time slots" },
  ],
};

const SHORT_PLACEHOLDERS: Record<string, string> = {
  approver: "Name or role (e.g. Dr. Nair)",
  content_owner: "Who provides text & photos?",
  deliverable: "e.g. 5-page clinic website",
};

const DESCRIPTIVE_PLACEHOLDERS: Record<string, string> = {
  definition_of_done: "What must work before handover?",
  features: "e.g. contact form, WhatsApp button, gallery",
  goal_audience: "Who is it for and what should they do?",
  shop_payment_delivery: "Payment methods & delivery/shipping rules",
  look_and_feel: "Style notes or reference sites discussed",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ABBREV_END = /(?:^|\s)(?:dr|mr|mrs|ms|prof|sr|jr|st|e\.g|i\.e)\.$/i;

function formatIsoDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso.trim();
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return iso.trim();
  return `${day} ${MONTHS[monthIdx]} ${m[1]}`;
}

/** Splits freeform notes into lines/sentences without breaking "Dr." or "e.g.". */
function splitRemarkSegments(raw: string): string[] {
  const out: string[] = [];
  for (const line of raw.split(/\r?\n+/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let start = 0;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if ((ch === "." || ch === "!" || ch === "?") && (i + 1 === trimmed.length || /\s/.test(trimmed[i + 1]))) {
        const chunk = trimmed.slice(start, i + 1).trim();
        if (ch === "." && ABBREV_END.test(chunk)) continue;
        if (chunk) out.push(chunk);
        start = i + 1;
      }
    }
    const tail = trimmed.slice(start).trim();
    if (tail) out.push(tail);
  }
  return out;
}

/** Builds and validates one integrated call-sheet answer for a decision. */
function validateCallDraft(
  decisionId: string,
  draft: CallDraft | undefined
): { value: string | null; error: string | null } {
  const raw = (draft?.value ?? "").trim();
  const extra = (draft?.extra ?? "").trim();
  if (!raw && !extra) return { value: null, error: null };

  if (decisionId === "budget") {
    if (!raw) return { value: null, error: null };
    if (!/\d/.test(raw)) {
      return { value: null, error: "Enter a number or range (e.g. 45,000)." };
    }
    const ends = raw.split(/\s*(?:–|-|\bto\b)\s*/i);
    if (ends.length === 2 && isReversedRange(ends[0], ends[1])) {
      return { value: null, error: "The first amount is higher than the second." };
    }
    return { value: withCurrency(raw), error: null };
  }

  if (decisionId === "pages") {
    if (!raw && extra) return { value: extra, error: null };
    const count = Number(raw);
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      return { value: null, error: "Enter a whole number between 1 and 500." };
    }
    const base = count === 1 ? "1 page" : `${count} pages`;
    return { value: extra ? `${base}: ${extra}` : base, error: null };
  }

  if (decisionId === "deadline") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw) && raw < todayIso()) {
      return { value: null, error: "Choose today or a later date." };
    }
    return { value: formatIsoDate(raw), error: null };
  }

  if (decisionId in CHOICE_OPTIONS) {
    if (raw && extra) return { value: `${raw} (${extra})`, error: null };
    return { value: raw || extra, error: null };
  }

  return { value: raw || extra, error: null };
}

/** Answers were typed on the call sheet and not saved yet. */
function callInProgress(projectId: string): boolean {
  const drafts = readDraft<Record<string, CallDraft>>(`${projectId}.call`, {});
  return (
    Object.values(drafts).some((d) => d.value || d.extra) ||
    readDraft(`${projectId}.extra`, "") !== ""
  );
}

export function AskClientView({
  project,
  derived,
  onBackToReview,
  onGoToBrief,
  onRead,
  aiOn,
  onAddFollowUp,
  onAddRemarks,
  onAnswer,
  onResolveConflict,
  onCreateLink,
  onRevokeLink,
  onRouteToCall,
  onMoveToCall,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
  onBackToReview: () => void;
  onGoToBrief: () => void;
  onRead: (text: string) => Promise<Reading>;
  aiOn: boolean;
  onAddFollowUp: (
    text: string,
    kind: "follow_up" | "call_notes",
    reading: Reading
  ) => { found: number };
  onAddRemarks: (lines: string[]) => void;
  onAnswer: (decision: string, text: string) => void;
  onResolveConflict: (
    conflict: ConflictRecord,
    resolution: "keep_a" | "keep_b" | "keep_tbc",
    note?: string
  ) => void;
  onCreateLink: (questions: ClientQuestion[], sketchIds: string[]) => Promise<string>;
  onRevokeLink: (linkId: string) => Promise<boolean>;
  onRouteToCall: (decision: string, direct: boolean) => void;
  onMoveToCall: (decision: string) => void;
  onToast: (msg: string) => void;
}) {
  const plan = useMemo(
    () => buildEscalationPlan(project, derived),
    [project, derived]
  );

  const initialStage = (): Stage => {
    if (plan.totalOpen === 0) return "call";
    if (plan.hasFollowUpReply) return "call";
    if (plan.quickItems.length === 0 && !plan.visualDecision) return "call";
    if (plan.hasSubmittedLink) return "reply";
    if (callInProgress(project.id)) return "call";
    return "send";
  };

  const [stage, setStage] = useState<Stage>(initialStage);
  const [stageDir, setStageDir] = useState<"forward" | "back">("forward");
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const directCallIds = useMemo(() => {
    const latest = new Map<string, boolean>();
    for (const c of project.choices) {
      if (c.type === "route_to_call") latest.set(c.decision, c.direct);
    }
    const set = new Set<string>();
    for (const [id, direct] of latest) {
      if (direct) set.add(id);
    }
    return set;
  }, [project.choices]);
  const [includeSketches, setIncludeSketches] = useState(
    Boolean(plan.visualDecision)
  );
  const [hasSentFirstAsk, setHasSentFirstAsk] = useState(
    () =>
      project.clientLinks.some((l) => !l.revokedAt) ||
      plan.hasFollowUpReply ||
      plan.hasSubmittedLink
  );
  const [busy, setBusy] = useState<"link" | "reply" | "call" | null>(null);
  const [showMsgPreview, setShowMsgPreview] = useState(false);
  const linkSessionKey = `briefready.link.${project.id}`;
  const [lastRawUrl, setLastRawUrl] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const saved = window.sessionStorage.getItem(linkSessionKey);
      if (!saved) return null;
      const stillActive = project.clientLinks.some(
        (l) => !l.revokedAt && saved.includes(l.tokenPreview.slice(0, 6))
      );
      return stillActive ? saved : null;
    } catch {
      return null;
    }
  });
  const [copiedKey, setCopiedKey] = useState<"msg" | "url" | null>(null);
  const [replyText, setReplyText] = useDraft(`${project.id}.reply`, "");
  const [replySnapshot, setReplySnapshot] = useState<ReplySnapshot | null>(null);
  const [clearedQuickIds, setClearedQuickIds] = useState<Set<string>>(() => new Set());
  const [quickDrafts, setQuickDrafts] = useDraft<Record<string, string>>(`${project.id}.quick`, {});
  const [callDrafts, setCallDrafts] = useDraft<Record<string, CallDraft>>(`${project.id}.call`, {});
  const [callErrors, setCallErrors] = useState<Record<string, string>>({});
  const [extraCallDetails, setExtraCallDetails] = useDraft(`${project.id}.extra`, "");
  const [callSummary, setCallSummary] = useState<CallUpdateSummary | null>(null);
  const [callSnapshot, setCallSnapshot] = useState<CallSnapshot | null>(null);
  const [noteMap, setNoteMap] = useDraft<Record<string, string>>(`${project.id}.notes`, {});

  const topRef = useRef<HTMLDivElement>(null);
  const linkBoxRef = useRef<HTMLDivElement>(null);
  const prevSubmittedRef = useRef(plan.hasSubmittedLink);

  // If the client answers the link while this screen is open on Stage 1, show Quick check
  React.useEffect(() => {
    if (!prevSubmittedRef.current && plan.hasSubmittedLink && stage === "send") {
      setStageDir("forward");
      setStage("reply");
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    prevSubmittedRef.current = plan.hasSubmittedLink;
  }, [plan.hasSubmittedLink, stage]);

  const STAGE_ORDER: Record<Stage, number> = { send: 0, reply: 1, call: 2 };
  function goStage(next: Stage) {
    if (next === stage) return;
    setStageDir(STAGE_ORDER[next] > STAGE_ORDER[stage] ? "forward" : "back");
    setStage(next);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const activeLinks = project.clientLinks.filter((l) => !l.revokedAt);
  const answeredLinks = project.clientLinks.filter((l) => Boolean(l.submittedAt));
  const callRequestedFromLink = answeredLinks.find((l) => Boolean(l.clientNote));

  // The three sketches that suit this project, by fixed rules.
  const sketches = useMemo(
    () =>
      sketchesFor(
        project.messages.filter((m) => m.kind !== "call_notes").map((m) => m.rawText),
        derived.exclusions.map((x) => x.quote).filter(Boolean)
      ),
    [project.messages, derived.exclusions]
  );

  // Split quick items between async (Link / WhatsApp) and directly routed to Call Sheet
  const asyncQuickItems = plan.quickItems.filter(
    (q) => !directCallIds.has(q.decision.id)
  );
  const directQuickItems = plan.quickItems.filter((q) =>
    directCallIds.has(q.decision.id)
  );
  const visualSentDirect = Boolean(
    plan.visualDecision && directCallIds.has(plan.visualDecision.id)
  );
  const selectedQuick = asyncQuickItems.filter(
    (q) => !excludedIds.has(q.decision.id)
  );
  const willSendSketches =
    Boolean(plan.visualDecision) && !visualSentDirect && includeSketches;
  const replyWarnings = useMemo(() => detectSensitiveData(replyText), [replyText]);
  const allCallText = [
    ...Object.values(callDrafts).flatMap((d) => [d.value, d.extra ?? ""]),
    ...Object.values(noteMap),
    extraCallDetails,
  ]
    .filter(Boolean)
    .join("\n");
  const callWarnings = detectSensitiveData(allCallText);

  // Single-pass async lock: once a reply is checked or call notes are saved, the flow stays forward.
  const asyncRoundDone =
    plan.hasFollowUpReply || plan.hasSubmittedLink || Boolean(replySnapshot);
  const heldForCallCount =
    plan.conflictItems.length +
    plan.callItems.length +
    directQuickItems.length +
    (visualSentDirect ? 1 : 0);
  const allSettled = plan.totalOpen === 0;
  const hasVisualForAsync = Boolean(plan.visualDecision) && !visualSentDirect;
  const canDoQuickStage =
    !asyncRoundDone && (asyncQuickItems.length > 0 || hasVisualForAsync);

  // AI only rewords the questions. What is asked was decided above, by rules.
  const wording = useWording(
    project.id,
    plan.quickItems.map((q) => ({
      decision: q.decision.id,
      question: q.question.slice(0, 600),
      quotes: q.decision.quotes.slice(0, 8).map((x) => x.slice(0, 400)),
    })),
    aiOn && canDoQuickStage
  );
  const wordsFor = (q: QuickItem) => wording.wordsFor(q.decision.id, q.question);
  const titleOf = (q: QuickItem) =>
    q.with ? `${q.decision.title} + ${q.with.title.toLowerCase()}` : q.decision.title;
  /** On the call sheet a joined question becomes its two topics again. */
  const forCall = (items: QuickItem[], reason: CallItem["reason"]): CallItem[] =>
    items.flatMap((q) =>
      [q.decision, ...(q.with ? [q.with] : [])].map((decision) => ({
        decision,
        question: q.with ? formatDecisionQuestion(decision, derived) : q.question,
        reason,
      }))
    );

  function sendDirectToCall(id: string, title: string) {
    // Both topics of a joined question go, and each can come back on its own.
    const both = plan.quickItems.find((q) => q.decision.id === id)?.with;
    onRouteToCall(id, true);
    if (both) onRouteToCall(both.id, true);
    onToast(`${title} moved to call sheet`);
  }

  function restoreToQuickAsk(id: string) {
    onRouteToCall(id, false);
  }

  // Items specifically touched by the client's reply (or answered via the link)
  const touchedDecisions = useMemo<DecisionView[]>(() => {
    const ids = new Set<string>();
    if (replySnapshot) {
      for (const d of derived.decisions) {
        const hasNewFinding = d.activeFindings.some(
          (ef) => !replySnapshot.findingIds.has(ef.finding.id)
        );
        const justConfirmed =
          d.status === "confirmed" && !replySnapshot.confirmedIds.has(d.id);
        const conflictFromReply =
          Boolean(d.conflict && !d.conflict.resolved) &&
          (!replySnapshot.findingIds.has(d.conflict!.findingA.id) ||
            !replySnapshot.findingIds.has(d.conflict!.findingB.id));
        if (hasNewFinding || justConfirmed || conflictFromReply) {
          ids.add(d.id);
        }
      }
    } else {
      // Only what the client answered. Skipped questions are on the call sheet.
      for (const c of project.choices) {
        if (c.type === "client_confirm_answer") ids.add(c.decision);
      }
    }
    return derived.decisions.filter(
      (d) => ids.has(d.id) && !clearedQuickIds.has(d.id)
    );
  }, [derived.decisions, replySnapshot, project.choices, clearedQuickIds]);

  function clearQuickItem(id: string) {
    const next = new Set(clearedQuickIds).add(id);
    const remaining = touchedDecisions.filter((d) => !next.has(d.id)).length;
    setClearedQuickIds(next);
    if (remaining === 0) {
      setStageDir("forward");
      setStage("call");
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // Everything that stays open for the Call Sheet (every open item counted exactly once)
  const callSheetVisualItem: CallItem[] = plan.visualDecision
    ? [
        {
          decision: plan.visualDecision,
          question: visualSentDirect
            ? "Talk through visual style and reference examples on the call."
            : "Send the client link with 3 layout sketches, or talk through visual references on the call.",
          reason: visualSentDirect ? "Direct to call" : "Visual",
        },
      ]
    : [];

  const stage3Items: CallItem[] = [
    ...plan.callItems,
    ...forCall(directQuickItems, "Direct to call"),
    ...forCall(asyncQuickItems, "Still open"),
    ...callSheetVisualItem,
  ];
  const stage3Count = plan.conflictItems.length + stage3Items.length;

  // Visual breakdown counts (derived directly from derived.decisions)
  const confirmedList = derived.decisions.filter((d) => d.status === "confirmed");
  const ruledOutList = derived.decisions.filter((d) => d.status === "ruled_out");
  const conflictCount = plan.conflictItems.length;
  const nonConflictOpenCount = stage3Items.length;

  // Delta after saving call notes
  const callConfirmedDelta = callSnapshot
    ? Math.max(0, confirmedList.length - callSnapshot.confirmedCount)
    : 0;

  // Ready-to-send WhatsApp / email text — text questions only, never links or app notes
  const builtMessage =
    selectedQuick.length === 0
      ? ""
      : [
          selectedQuick.length === 1
            ? "Hi! Before I quote, one quick question:"
            : `Hi! Before I quote, ${selectedQuick.length} quick questions:`,
          ...selectedQuick.map((q, i) => `${i + 1}. ${wordsFor(q)}`),
        ].join("\n");

  async function copyToClipboard(
    text: string,
    key: "msg" | "url",
    toastMsg: string
  ) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopiedKey(key);
    if (key === "msg") setHasSentFirstAsk(true);
    onToast(toastMsg);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleCreateLink() {
    const chosen = selectedQuick.slice(0, 5);
    if (busy || (chosen.length === 0 && !willSendSketches)) return;
    setBusy("link");
    let url: string;
    try {
      const questions = chosen.flatMap((q) =>
        clientQuestions(derived, [q.decision.id]).map((base): ClientQuestion => ({
          ...base,
          question: wordsFor(q),
          ...(q.with
            ? { quickAnswers: [], also: { id: q.with.id, title: q.with.title } }
            : {}),
        }))
      );
      const rawToken = await onCreateLink(questions, willSendSketches ? sketches.ids : []);
      // The part after "#" is never sent to a server, so the secret stays out of logs.
      url = `${window.location.origin}/c#${rawToken}`;
    } catch {
      onToast("The link could not be created. Copy the message instead.");
      return;
    } finally {
      setBusy(null);
    }
    setLastRawUrl(url);
    try {
      window.sessionStorage.setItem(linkSessionKey, url);
    } catch {}
    setHasSentFirstAsk(true);
    onToast("Client link created — copy and send it");
    requestAnimationFrame(() =>
      linkBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    );
  }

  async function handleDeleteLink(id: string, preview: string) {
    if (!(await onRevokeLink(id))) {
      onToast("The link is still active. Try again.");
      return;
    }
    if (lastRawUrl?.includes(preview.slice(0, 6))) {
      setLastRawUrl(null);
      try {
        window.sessionStorage.removeItem(linkSessionKey);
      } catch {}
    }
    onToast("Link deleted. It no longer opens.");
  }

  function toggleQuestion(id: string) {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCheckReply(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !replyText.trim() || replyWarnings.length > 0) return;
    const text = replyText.trim();
    const before: ReplySnapshot = {
      findingIds: new Set(project.findings.map((f) => f.id)),
      confirmedIds: new Set(
        derived.decisions.filter((d) => d.status === "confirmed").map((d) => d.id)
      ),
      linkIds: answeredLinks.map((l) => l.id),
      source: "reply",
    };
    setBusy("reply");
    const reading = await onRead(text);
    setBusy(null);
    const { found } = onAddFollowUp(text, "follow_up", reading);
    setReplyText("");
    // This screen may have been left meanwhile, so the kept text goes here too.
    writeDraft(`${project.id}.reply`, "");
    setHasSentFirstAsk(true);
    if (found === 0) {
      onToast("No answers found in that reply. You can still send your questions.");
      return;
    }
    setReplySnapshot(before);
    setClearedQuickIds(new Set());
    onToast(
      aiOn && reading.source === "basic"
        ? "The AI is busy. Look for anything that was missed."
        : "Reply checked — review the updates below"
    );
  }

  function updateCallDraft(id: string, patch: Partial<CallDraft>) {
    setCallDrafts((prev) => ({
      ...prev,
      [id]: { value: prev[id]?.value ?? "", extra: prev[id]?.extra ?? "", ...patch },
    }));
    setCallErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  async function handleValidateAndUpdateBrief(e: React.FormEvent) {
    e.preventDefault();
    if (busy || callWarnings.length > 0) return;

    const nextErrors: Record<string, string> = {};
    const validAnswers: Array<{ decision: string; value: string }> = [];

    for (const item of stage3Items) {
      const { value, error } = validateCallDraft(
        item.decision.id,
        callDrafts[item.decision.id]
      );
      if (error) nextErrors[item.decision.id] = error;
      else if (value) validAnswers.push({ decision: item.decision.id, value });
    }

    if (Object.keys(nextErrors).length > 0) {
      setCallErrors(nextErrors);
      onToast("Fix the highlighted answer before updating");
      return;
    }

    const crossAnswers: Array<{ decision: string; value: string }> = [];
    for (const c of plan.conflictItems) {
      if (c.acrossTopics && noteMap[c.id]?.trim()) {
        crossAnswers.push({ decision: c.decision, value: noteMap[c.id].trim() });
      }
    }

    // Route extra details: matching lines update brief fields; unmatched lines go to Remarks
    const segments = splitRemarkSegments(extraCallDetails);
    const matchedSegments: string[] = [];
    const remarkLines: string[] = [];
    let notes: Reading = { source: "basic", findings: [] };
    if (segments.length > 0) {
      setBusy("call");
      const whole = segments.join("\n");
      const reading = await onRead(whole);
      setBusy(null);
      const found = notesForPoints(whole, reading.findings);
      const newLine = new Map<number, number>();
      segments.forEach((seg, i) => {
        if (!found.has(i + 1)) remarkLines.push(seg);
        else newLine.set(i + 1, matchedSegments.push(seg));
      });
      notes = {
        source: reading.source,
        findings: reading.findings.flatMap((f) => {
          const line = newLine.get(f.line);
          return line ? [{ ...f, line }] : [];
        }),
      };
    }

    const fieldsSaved = validAnswers.length + crossAnswers.length;
    if (fieldsSaved === 0 && matchedSegments.length === 0 && remarkLines.length === 0) {
      onToast("Fill in at least one answer or note to update the brief");
      return;
    }

    setCallSnapshot({
      openCount: stage3Count,
      confirmedCount: confirmedList.length,
    });

    for (const ans of [...validAnswers, ...crossAnswers]) {
      onAnswer(ans.decision, ans.value);
    }
    if (matchedSegments.length > 0) {
      onAddFollowUp(matchedSegments.join("\n"), "call_notes", notes);
    }
    if (remarkLines.length > 0) {
      onAddRemarks(remarkLines);
    }

    const leftDrafts = { ...callDrafts };
    for (const ans of validAnswers) delete leftDrafts[ans.decision];
    const leftNotes = { ...noteMap };
    for (const c of plan.conflictItems) if (c.acrossTopics) delete leftNotes[c.id];
    writeDraft(`${project.id}.call`, leftDrafts);
    writeDraft(`${project.id}.notes`, leftNotes);
    writeDraft(`${project.id}.extra`, "");
    setCallDrafts(leftDrafts);
    setNoteMap(leftNotes);
    setExtraCallDetails("");
    setCallErrors({});
    setCallSummary({
      fieldsSaved,
      matchedExtraLines: matchedSegments.length,
      remarksAdded: remarkLines.length,
    });

    const parts: string[] = [];
    if (fieldsSaved > 0) parts.push(`${fieldsSaved} ${fieldsSaved === 1 ? "answer" : "answers"} saved`);
    if (matchedSegments.length > 0) {
      parts.push(`${matchedSegments.length} ${matchedSegments.length === 1 ? "detail" : "details"} merged`);
    }
    if (remarkLines.length > 0) {
      parts.push(`${remarkLines.length} ${remarkLines.length === 1 ? "remark" : "remarks"} added`);
    }
    onToast(`Brief updated — ${parts.join(" · ")}`);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const linkList = activeLinks.length > 0 && (
    <ul className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)]">
      {activeLinks.map((link) => (
        <li
          key={link.id}
          className="flex items-center justify-between gap-2 pt-3 pb-1"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-[var(--text)]">
              /c#{link.tokenPreview}
            </span>
            <span className="text-[var(--text-dim)]">
              {link.questionDecisions.length} Qs
              {link.includeSketches ? " + sketches" : ""}
            </span>
            {link.submittedAt ? (
              <span
                className="font-medium"
                style={{ color: "var(--ok)" }}
              >
                Answered
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-sec)]">
                <span className="wait-dot" aria-hidden="true" />
                Waiting for answers
              </span>
            )}
            {link.clientNote && (
              <span
                className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                style={{
                  borderColor: "var(--warn-border)",
                  backgroundColor: "var(--warn-bg)",
                  color: "var(--accent-light)",
                }}
              >
                Call requested
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleDeleteLink(link.id, link.tokenPreview)}
            aria-label="Delete link"
            className="br-press -mr-3 grid h-10 w-10 shrink-0 place-items-center rounded-[6px] text-[var(--text-dim)] hover:text-[var(--danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </li>
      ))}
    </ul>
  );

  const stageClass =
    stageDir === "forward" ? "br-slide-forward" : "br-slide-back";

  return (
    <div
      ref={topRef}
      className="mx-auto w-full max-w-[820px] scroll-mt-20 space-y-5 px-4 py-7 sm:px-5"
    >
      <Walkthrough key={stage} screen={stage === "send" ? "ask" : stage} />
      {/* Header + single-pass 3-step stepper */}
      <div className="br-no-print">
        <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[var(--text)]">
          Ask your client
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-sec)]">
          One quick pass by link or WhatsApp. Anything still open goes to a single call sheet.
        </p>

        <nav
          aria-label="Client follow-up steps"
          data-tour="stages"
          className="mt-4 grid grid-cols-3 gap-2"
        >
          {/* Step 1 */}
          <button
            type="button"
            onClick={() => {
              if (!asyncRoundDone) goStage("send");
            }}
            disabled={asyncRoundDone && stage !== "send"}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "send"
                ? "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--bg-panel)] disabled:opacity-80"
            }`}
          >
            <span className="flex w-full items-center justify-between gap-1 text-[11.5px] font-medium whitespace-nowrap">
              <span
                style={{
                  color:
                    stage === "send"
                      ? "var(--accent-light)"
                      : hasSentFirstAsk || asyncRoundDone || !canDoQuickStage
                        ? "var(--ok)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">
                  {asyncRoundDone || (hasSentFirstAsk && stage !== "send") ? "1 · Sent" : "1 · Ask"}
                </span>
                <span className="hidden sm:inline">
                  {asyncRoundDone || (hasSentFirstAsk && stage !== "send") ? "1 · Sent" : "1 · Send questions"}
                </span>
              </span>
              {(asyncRoundDone || (hasSentFirstAsk && stage !== "send")) && (
                <Check
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--ok)" }}
                  strokeWidth={2.25}
                />
              )}
            </span>
            <span className="mt-0.5 max-w-full text-[12.5px] leading-tight font-medium break-words text-[var(--text)]">
              {asyncRoundDone
                ? "Answers received"
                : canDoQuickStage
                  ? asyncQuickItems.length > 0
                    ? `${asyncQuickItems.length} Qs${hasVisualForAsync ? " + visual" : ""}`
                    : "1 visual"
                  : "All on call"}
            </span>
          </button>

          {/* Step 2 */}
          <button
            type="button"
            onClick={() => goStage("reply")}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "reply"
                ? "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--bg-panel)]"
            }`}
          >
            <span className="flex w-full items-center justify-between gap-1 text-[11.5px] font-medium whitespace-nowrap">
              <span
                style={{
                  color:
                    stage === "reply"
                      ? "var(--accent-light)"
                      : asyncRoundDone
                        ? "var(--ok)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">2 · Check</span>
                <span className="hidden sm:inline">2 · Check reply</span>
              </span>
              {asyncRoundDone && stage !== "reply" && (
                <Check
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--ok)" }}
                  strokeWidth={2.25}
                />
              )}
            </span>
            <span className="mt-0.5 max-w-full text-[12.5px] leading-tight font-medium break-words text-[var(--text)]">
              {plan.hasSubmittedLink
                ? "Link received"
                : replySnapshot || plan.hasFollowUpReply
                  ? "Checked"
                  : "Paste reply"}
            </span>
          </button>

          {/* Step 3 */}
          <button
            type="button"
            onClick={() => goStage("call")}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "call"
                ? allSettled
                  ? "border-[var(--ok-border)] bg-[var(--ok-bg)]"
                  : conflictCount > 0
                    ? "border-[var(--danger-border)] bg-[var(--danger-bg)]"
                    : "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--bg-panel)]"
            }`}
          >
            <span className="flex w-full items-center justify-between gap-1 text-[11.5px] font-medium whitespace-nowrap">
              <span
                style={{
                  color: allSettled
                    ? "var(--ok)"
                    : stage === "call" && conflictCount > 0
                      ? "var(--danger)"
                      : stage === "call"
                        ? "var(--accent-light)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">3 · Call</span>
                <span className="hidden sm:inline">3 · Call sheet</span>
              </span>
              {allSettled && (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--ok)" }}
                  strokeWidth={2}
                />
              )}
            </span>
            <span className="mt-0.5 max-w-full text-[12.5px] leading-tight font-medium break-words text-[var(--text)]">
              {allSettled
                ? "None needed"
                : stage === "call"
                  ? `${stage3Count} left`
                  : `${asyncRoundDone ? stage3Count : heldForCallCount} held`}
            </span>
          </button>
        </nav>
      </div>

      {/* ================================================================
          STAGE 1 — One quick ask (Link or WhatsApp)
          ================================================================ */}
      {stage === "send" && (
        <div key="stage-send" className={`${stageClass} br-no-print space-y-4`}>
          {!canDoQuickStage ? (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 text-center">
              <p className="text-[15px] font-medium text-[var(--text)]">
                {allSettled
                  ? "Every detail is already confirmed"
                  : plan.hasSubmittedLink || replySnapshot
                    ? "Client reply received"
                    : "No easy questions left to message"}
              </p>
              <p className="mt-1 text-[13.5px] text-[var(--text-sec)]">
                {allSettled
                  ? "Go straight to your brief."
                  : plan.hasSubmittedLink || replySnapshot
                    ? "Review their answers in Quick check before opening the call sheet."
                    : `${stage3Count} remaining ${stage3Count === 1 ? "item belongs" : "items belong"} on the call sheet.`}
              </p>
              <button
                type="button"
                onClick={() =>
                  allSettled
                    ? onGoToBrief()
                    : plan.hasSubmittedLink || replySnapshot
                      ? goStage("reply")
                      : goStage("call")
                }
                className="br-press br-btn-primary mt-4 inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a]"
              >
                {allSettled
                  ? "Open final brief"
                  : plan.hasSubmittedLink || replySnapshot
                    ? "Open quick check"
                    : "Open call sheet"}
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </section>
          ) : (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text)]">
                  <MessageSquare
                    className="h-4 w-4 text-[var(--accent-light)]"
                    strokeWidth={1.75}
                  />
                  Send easy questions once
                </h2>
                <span className="text-xs text-[var(--text-dim)]">
                  {selectedQuick.length} selected
                  {willSendSketches ? " + 3 sketches" : ""}
                </span>
              </div>

              {asyncQuickItems.length > 0 && (
                <ul data-tour="questions" className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                  {asyncQuickItems.map((item) => {
                    const { decision, answerHint } = item;
                    const included = !excludedIds.has(decision.id);
                    return (
                      <li
                        key={decision.id}
                        className="flex items-start justify-between gap-3 py-3"
                      >
                        <label
                          className={`flex min-w-0 flex-1 cursor-pointer items-start gap-3 transition-opacity duration-150 ${
                            included ? "" : "opacity-60"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() => toggleQuestion(decision.id)}
                            className="mt-0.5 h-5 w-5 shrink-0 rounded accent-[var(--accent)]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="text-[13.5px] font-medium text-[var(--text)]">
                                {titleOf(item)}
                              </span>
                              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-sec)]">
                                {answerHint}
                              </span>
                            </span>
                            <span className="mt-0.5 block text-[13px] leading-snug text-[var(--text-sec)]">
                              {wordsFor(item)}
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() => sendDirectToCall(decision.id, titleOf(item))}
                          data-tour="to-call"
                          className="br-press br-btn-ghost mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-[7px] px-2 py-1 max-sm:-my-2 max-sm:min-h-11 max-sm:px-3 text-[11.5px] font-medium whitespace-nowrap text-[var(--text-dim)]"
                        >
                          <Phone className="h-3 w-3" strokeWidth={1.75} />
                          <span className="hidden sm:inline">Send to call</span>
                          <span className="sm:hidden">Call</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {wording.waiting && (
                <p role="status" className="mt-2 flex min-h-10 items-center gap-2 text-xs text-[var(--text-dim)]">
                  <Spinner />
                  AI is making these questions friendlier. You can already send them.
                </p>
              )}

              {wording.ready && (
                <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-xs text-[var(--text-dim)]">
                  {wording.original ? "Original words" : "Worded by AI. Read them before you send."}
                  <button
                    type="button"
                    onClick={() => wording.setOriginal(!wording.original)}
                    className="br-press min-h-10 px-1 font-medium text-[var(--text-soft)] hover:text-[var(--text)]"
                  >
                    {wording.original ? "Use the AI's words" : "Use the original words"}
                  </button>
                </p>
              )}

              {hasVisualForAsync && plan.visualDecision && (
                <div data-tour="sketches" className="mt-4 flex items-start justify-between gap-3 rounded-[9px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-3">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={includeSketches}
                      onChange={(e) => setIncludeSketches(e.target.checked)}
                      className="h-5 w-5 shrink-0 rounded accent-[var(--accent)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-start gap-2 text-[13.5px] leading-snug font-medium text-[var(--text)]">
                        <span>
                          <Layers
                            className="mr-1.5 inline h-3.5 w-3.5 align-[-2px] text-[var(--accent-light)]"
                            strokeWidth={1.75}
                          />
                          3 layout sketches for &ldquo;{plan.visualDecision.title}&rdquo;
                        </span>
                        <span className="rounded-full border border-[var(--warn-border)] bg-[var(--bg-well)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-light)]">
                          Link only
                        </span>
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-soft)]">
                        {sketches.label ? `Chosen for ${sketches.label}. ` : ""}Client picks one closest layout direction inside the link.
                      </span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      sendDirectToCall(
                        plan.visualDecision!.id,
                        plan.visualDecision!.title
                      )
                    }
                    className="br-press br-btn-ghost inline-flex shrink-0 items-center gap-1 rounded-[7px] px-2 py-1 max-sm:-my-2 max-sm:min-h-11 max-sm:px-3 text-[11.5px] font-medium whitespace-nowrap text-[var(--text-soft)]"
                  >
                    <Phone className="h-3 w-3" strokeWidth={1.75} />
                    <span className="hidden sm:inline">Send to call</span>
                    <span className="sm:hidden">Call</span>
                  </button>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCreateLink}
                  data-tour="link"
                  disabled={busy === "link" || (selectedQuick.length === 0 && !willSendSketches)}
                  className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-45"
                >
                  {busy === "link" ? <Spinner /> : <Link2 className="h-4 w-4" strokeWidth={2} />}
                  {busy === "link" ? "Creating…" : "Create client link"}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      builtMessage,
                      "msg",
                      "WhatsApp message copied"
                    )
                  }
                  disabled={selectedQuick.length === 0}
                  data-tour="message"
                  className="br-press br-btn-subtle inline-flex items-center gap-2 rounded-[9px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--text)] disabled:opacity-45"
                >
                  {copiedKey === "msg" ? (
                    <Check
                      className="br-check-pop h-4 w-4 text-[var(--ok)]"
                      strokeWidth={2.25}
                    />
                  ) : (
                    <Copy className="h-4 w-4" strokeWidth={1.75} />
                  )}
                  {copiedKey === "msg" ? "Copied!" : "Copy message"}
                </button>

                {selectedQuick.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowMsgPreview((v) => !v)}
                    className="br-press -my-2 ml-auto min-h-10 px-1 text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
                  >
                    {showMsgPreview ? "Hide text" : "View text"}
                  </button>
                )}
              </div>

              {willSendSketches && (
                <p className="mt-2.5 text-xs text-[var(--text-dim)]">
                  Layout sketches are shared through the client link — copied message contains text questions only.
                </p>
              )}

              {showMsgPreview && builtMessage && (
                <pre className="br-view-enter mt-3 overflow-x-hidden whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[8px] bg-[var(--bg-well)] p-3.5 font-sans text-[13px] leading-relaxed text-[var(--text-soft)]">
                  {builtMessage}
                </pre>
              )}

              {lastRawUrl && (
                <div
                  ref={linkBoxRef}
                  className="br-view-enter mt-4 flex flex-wrap items-center justify-between gap-2 scroll-mb-24 rounded-[9px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3.5 py-2.5"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--text)]">
                    {lastRawUrl}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(lastRawUrl, "url", "Link copied")}
                      className="br-press br-btn-subtle inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                    >
                      {copiedKey === "url" ? (
                        <Check
                          className="br-check-pop h-3 w-3 text-[var(--ok)]"
                          strokeWidth={2.25}
                        />
                      ) : (
                        <Copy className="h-3 w-3" strokeWidth={1.75} />
                      )}
                      {copiedKey === "url" ? "Copied" : "Copy link"}
                    </button>
                    <a
                      href={lastRawUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="br-press br-btn-subtle inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                    >
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                      Open link
                    </a>
                  </div>
                  <p className="w-full text-xs leading-relaxed text-[var(--text-soft)]">
                    This link opens the client questionnaire. Once completed, answers are fetched back into the app automatically.
                  </p>
                </div>
              )}

              {linkList}

              {heldForCallCount > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5 text-xs text-[var(--text-sec)]">
                  <p>
                    On the call sheet:{" "}
                    {plan.conflictItems.length > 0 && (
                      <strong className="font-medium text-[var(--danger)]">
                        {plan.conflictItems.length}{" "}
                        {plan.conflictItems.length === 1 ? "conflict" : "conflicts"}
                      </strong>
                    )}
                    {plan.conflictItems.length > 0 &&
                      (plan.callItems.length > 0 || directQuickItems.length > 0 || visualSentDirect) &&
                      " · "}
                    {plan.callItems.length > 0 && (
                      <strong className="font-medium text-[var(--text)]">
                        {plan.callItems.length}{" "}
                        {plan.callItems.length === 1
                          ? "detailed topic"
                          : "detailed topics"}
                      </strong>
                    )}
                    {plan.callItems.length > 0 &&
                      (directQuickItems.length > 0 || visualSentDirect) &&
                      " · "}
                    {(directQuickItems.length > 0 || visualSentDirect) && (
                      <strong className="font-medium text-[var(--accent-light)]">
                        {directQuickItems.length + (visualSentDirect ? 1 : 0)} moved directly
                      </strong>
                    )}
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => goStage("call")}
                    className="br-press -my-2 min-h-10 font-medium text-[var(--text-soft)] hover:text-[var(--text)]"
                  >
                    View call sheet →
                  </button>
                </div>
              )}
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onBackToReview}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              Back to review
            </button>

            <button
              type="button"
              onClick={() => goStage("reply")}
              data-tour="got-reply"
              className={`br-press inline-flex items-center gap-2 rounded-[9px] px-5 py-2.5 text-[13.5px] font-semibold ${
                hasSentFirstAsk
                  ? "bg-[#f5f5f4] text-[#08080a] hover:bg-white"
                  : "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[#1f1f24]"
              }`}
            >
              {hasSentFirstAsk ? "Check their reply" : "Already got a reply?"}
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}

      {/* ================================================================
          STAGE 2 — Quick check first when answered, followed by Paste reply
          ================================================================ */}
      {stage === "reply" && (
        <div key="stage-reply" className={`${stageClass} br-no-print space-y-4`}>
          {/* Compact paper quick-check — shown FIRST when the client has answered */}
          {(replySnapshot || answeredLinks.length > 0) && touchedDecisions.length > 0 && (
            <section data-tour="quick-check" className="on-paper br-view-enter rounded-[14px] bg-paper p-5 text-ink sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink-line pb-3">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.015em]">
                    Quick check
                  </h2>
                  <p className="mt-0.5 text-[13px] text-ink-soft">
                    Only the points from this reply. Confirm them or send them to the call sheet.
                  </p>
                </div>
              </div>

              <ul className="divide-y divide-ink-line">
                {touchedDecisions.map((d) => {
                  const conflict =
                    d.conflict && !d.conflict.resolved ? d.conflict : null;
                  const draft = quickDrafts[d.id] ?? "";
                  const bestQuote = d.originalQuote ?? d.briefLine;

                  return (
                    <li key={d.id} className="py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">
                          {d.title}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={
                            conflict
                              ? { backgroundColor: "rgba(251,44,54,0.12)", color: "#991b1b" }
                              : d.status === "confirmed" || d.status === "ruled_out"
                                ? { backgroundColor: "rgba(4,120,87,0.12)", color: "#065f46" }
                                : { backgroundColor: "var(--paper-well)", color: "var(--ink-ask)" }
                          }
                        >
                          {conflict
                            ? "Clash"
                            : d.status === "confirmed"
                              ? "Confirmed"
                              : d.status === "ruled_out"
                                ? "Not included"
                                : "Needs a pick"}
                        </span>
                      </div>

                      {conflict ? (
                        <div className="mt-2.5 space-y-2.5">
                          <p className="text-[13.5px] text-ink-soft">
                            &ldquo;{conflict.findingA.quote}&rdquo; vs &ldquo;{conflict.findingB.quote}&rdquo;
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            {!conflict.acrossTopics && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onResolveConflict(conflict, "keep_a");
                                    clearQuickItem(d.id);
                                  }}
                                  className="btn btn-ink min-h-10 px-4 text-sm"
                                >
                                  {conflict.findingA.quote}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onResolveConflict(conflict, "keep_b");
                                    clearQuickItem(d.id);
                                  }}
                                  className="btn btn-ink min-h-10 px-4 text-sm"
                                >
                                  {conflict.findingB.quote}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => clearQuickItem(d.id)}
                              className="btn btn-plain min-h-10 text-sm"
                            >
                              Handle on call
                            </button>
                          </div>
                        </div>
                      ) : d.status === "confirmed" || d.status === "ruled_out" ? (
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <p className="min-w-0 text-[14px] font-medium break-words text-ink">
                            {d.briefLine}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              onMoveToCall(d.id);
                              clearQuickItem(d.id);
                              onToast(`${d.title} moved to call sheet`);
                            }}
                            className="btn btn-plain min-h-9 shrink-0 px-2 text-xs"
                          >
                            Move to call instead
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2 space-y-2">
                          <p className="text-[13.5px] text-ink-soft">
                            Reply said: &ldquo;{bestQuote}&rdquo;
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={draft}
                              onChange={(e) =>
                                setQuickDrafts((p) => ({
                                  ...p,
                                  [d.id]: e.target.value,
                                }))
                              }
                              placeholder="Type the final answer"
                              className="field field-sheet min-h-10 flex-1 min-w-[180px] text-sm"
                            />
                            <button
                              type="button"
                              disabled={!draft.trim()}
                              onClick={() => {
                                onAnswer(d.id, draft.trim());
                                setQuickDrafts((p) => ({ ...p, [d.id]: "" }));
                                clearQuickItem(d.id);
                              }}
                              className="btn btn-ink min-h-10 px-4 text-sm"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => clearQuickItem(d.id)}
                              className="btn btn-plain min-h-10 text-sm"
                            >
                              Send to call
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-ink-line pt-4">
                <button
                  type="button"
                  onClick={() => (allSettled ? onGoToBrief() : goStage("call"))}
                  data-tour="to-sheet"
                  className="btn btn-ink min-h-12 px-5"
                >
                  {allSettled ? "Open final brief" : "See what's left for a call"}
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {(replySnapshot || answeredLinks.length > 0) && touchedDecisions.length === 0 && (
            <section className="br-view-enter flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5">
              <p className="text-[14px] text-[var(--text-soft)]">
                {allSettled
                  ? "All points are settled — ready for the final brief."
                  : "Reply checked — remaining open points are ready on the call sheet."}
              </p>
              <button
                type="button"
                onClick={() => (allSettled ? onGoToBrief() : goStage("call"))}
                className="br-press inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-4 py-2 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
              >
                {allSettled ? "Open final brief" : "Open call sheet"}
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </section>
          )}

          {asyncRoundDone && linkList && (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] px-5 pb-3 sm:px-6 [&>ul]:mt-0 [&>ul]:border-t-0">
              {linkList}
            </section>
          )}

          {/* Reply input — follows Quick check when client answered, hidden once a WhatsApp reply is checked */}
          {!replySnapshot && (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 sm:p-6">
              <h2 className="text-[16px] font-semibold text-[var(--text)]">
                Paste their reply
              </h2>
              <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                We&rsquo;ll pull out only what they answered — nothing already settled shows up again.
              </p>

              <form onSubmit={handleCheckReply} data-tour="paste-reply" className="mt-4">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={4}
                  readOnly={busy === "reply"}
                  aria-label="Client reply"
                  name="reply"
                  maxLength={8000}
                  placeholder="Paste their WhatsApp reply or email here…"
                  className="w-full resize-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3.5 py-3 text-[14px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
                />

                {replyWarnings.length > 0 && (
                  <p
                    role="alert"
                    className="mt-2 flex items-center gap-1.5 text-xs"
                    style={{ color: "var(--warn)" }}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {sensitiveNotice(replyWarnings)}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => goStage("call")}
                    data-tour="to-sheet"
                    className="br-press min-h-10 text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
                  >
                    Skip to call sheet →
                  </button>
                  <button
                    type="submit"
                    disabled={busy === "reply" || !replyText.trim() || replyWarnings.length > 0}
                    className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-40"
                  >
                    {busy === "reply" ? "Checking…" : "Check reply"}
                    {busy === "reply" ? <Spinner /> : <ArrowRight className="h-4 w-4" strokeWidth={2} />}
                  </button>
                </div>
                {busy === "reply" && (
                  <div className="mt-5 border-t border-[var(--border)] pt-5">
                    <p role="status" className="mb-4 text-[13px] text-[var(--text-sec)]">
                      Reading the reply. This can take a few seconds.
                    </p>
                    <WaitLines widths={["46%", "78%", "62%"]} />
                  </div>
                )}
              </form>
            </section>
          )}

          {!asyncRoundDone && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => goStage("send")}
                className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
                Back to send questions
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          STAGE 3 — Visual summary (no boring lists!) + Call sheet + Wrap-up
          ================================================================ */}
      {stage === "call" && (
        <div key="stage-call" className={`${stageClass} space-y-5`}>
          {/* Visual status overview — replaces verbose verified/unverified lists */}
          <VisualScopeSummary
            confirmed={confirmedList}
            ruledOut={ruledOutList.length}
            conflicts={conflictCount}
            forCall={nonConflictOpenCount}
            callConfirmedDelta={callSnapshot ? callConfirmedDelta : null}
          />

          {/* Post-validation update banner */}
          {callSummary !== null && !allSettled && (
            <div className="br-no-print flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-4 py-3 text-[13px]">
              <span className="text-[var(--text)]">
                <strong>Brief updated</strong> —{" "}
                {[
                  callSummary.fieldsSaved > 0
                    ? `${callSummary.fieldsSaved} ${callSummary.fieldsSaved === 1 ? "answer" : "answers"} saved`
                    : null,
                  callSummary.matchedExtraLines > 0
                    ? `${callSummary.matchedExtraLines} extra ${callSummary.matchedExtraLines === 1 ? "detail" : "details"} merged`
                    : null,
                  callSummary.remarksAdded > 0
                    ? `${callSummary.remarksAdded} added to Remarks`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                · <strong>{stage3Count}</strong> still open.
              </span>
              <button
                type="button"
                onClick={onGoToBrief}
                className="br-press inline-flex shrink-0 items-center gap-1.5 rounded-[7px] bg-[#f5f5f4] px-3 py-1.5 text-xs font-semibold text-[#08080a] hover:bg-white"
              >
                Open brief
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          )}

          {allSettled ? (
            <section className="br-no-print rounded-[12px] border border-[var(--ok-border)] bg-[var(--ok-bg)] p-6 text-center">
              <CheckCircle2
                className="mx-auto h-7 w-7"
                style={{ color: "var(--ok)" }}
                strokeWidth={1.9}
              />
              <h2 className="mt-2.5 text-[18px] font-semibold text-[var(--text)]">
                No call needed — everything is settled
              </h2>
              <p className="mt-1 text-[13.5px] text-[var(--text-soft)]">
                Open the brief to edit, copy, or print it.
              </p>
              <button
                type="button"
                onClick={onGoToBrief}
                className="br-press mt-5 inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
              >
                Open final brief
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </section>
          ) : (
            <>
              {/* Single integrated Call sheet (answers + validation + remarks + print) */}
              <form
                onSubmit={handleValidateAndUpdateBrief}
                inert={busy === "call"}
                onKeyDown={(e) => {
                  // Enter in one box must not save a half-filled sheet mid-call.
                  if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
                }}
                noValidate
                data-tour="sheet"
                className="br-print-sheet rounded-[12px] border p-5 sm:p-6"
                style={{
                  backgroundColor:
                    conflictCount > 0 ? "var(--danger-bg)" : "var(--bg-panel)",
                  borderColor:
                    conflictCount > 0
                      ? "var(--danger-border)"
                      : "var(--border-strong)",
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text)]">
                      {conflictCount > 0 ? (
                        <AlertTriangle
                          className="h-4 w-4"
                          style={{ color: "var(--danger)" }}
                          strokeWidth={2}
                        />
                      ) : (
                        <Phone
                          className="h-4 w-4 text-[var(--accent-light)]"
                          strokeWidth={1.75}
                        />
                      )}
                      Call sheet ({stage3Count})
                    </h2>
                    <p className="br-no-print mt-1 text-[13px] text-[var(--text-sec)]">
                      Fill in answers during the call, then validate to update the brief.
                    </p>
                    {callRequestedFromLink?.clientNote && (
                      <p
                        className="br-no-print mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium"
                        style={{
                          borderColor: "var(--warn-border)",
                          backgroundColor: "var(--warn-bg)",
                          color: "var(--accent-light)",
                        }}
                      >
                        <Phone className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                        {callRequestedFromLink.clientNote}
                      </p>
                    )}
                    <p className="br-print-only mt-1 text-xs">
                      {project.title} · {derived.readinessLabel}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="br-no-print br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-[13px] font-medium text-[var(--text)]"
                  >
                    <Printer className="h-4 w-4" strokeWidth={1.75} />
                    Print call sheet
                  </button>
                </div>

                {confirmedList.length > 0 && (
                  <div className="br-print-only mt-4 border-t border-[var(--border)] pt-3">
                    <h3 className="text-[12.5px] font-semibold">
                      Already settled ({confirmedList.length})
                    </h3>
                    <ul className="mt-1.5 space-y-1 text-[12.5px]">
                      {confirmedList.map((d) => (
                        <li key={d.id}>
                          <span className="font-medium">{d.title}:</span>{" "}
                          {d.briefLine}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {plan.conflictItems.length > 0 && (
                  <div className="mt-4 space-y-2.5">
                    {plan.conflictItems.map((c) => (
                      <div
                        key={c.id}
                        className="br-keep-together rounded-[9px] bg-[var(--bg-well)]/90 p-3.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-medium text-[var(--text)]">
                            {c.decisionTitle}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: "var(--danger-bg)",
                              color: "var(--danger)",
                            }}
                          >
                            Conflict
                          </span>
                        </div>
                        <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                          A: &ldquo;{c.findingA.quote}&rdquo; (line {c.findingA.line}) · B: &ldquo;{c.findingB.quote}&rdquo; (line {c.findingB.line})
                        </p>
                        <div className="br-no-print mt-2.5 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={noteMap[c.id] ?? ""}
                            onChange={(e) =>
                              setNoteMap((p) => ({ ...p, [c.id]: e.target.value }))
                            }
                            aria-label={`Note about ${c.decisionTitle}`}
                            placeholder={
                              c.acrossTopics
                                ? "Type agreed answer (saved on Validate & update)"
                                : "Optional note"
                            }
                            className="w-full min-w-0 rounded-[6px] border border-[var(--border)] bg-[var(--bg-rail)] px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] sm:w-auto sm:flex-1"
                          />
                          {!c.acrossTopics && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onResolveConflict(c, "keep_a", noteMap[c.id])
                                }
                                className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                              >
                                Keep A
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onResolveConflict(c, "keep_b", noteMap[c.id])
                                }
                                className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                              >
                                Keep B
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onResolveConflict(c, "keep_tbc", noteMap[c.id])
                            }
                            className="br-press br-btn-ghost rounded-[6px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
                          >
                            Decide later
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {stage3Items.length > 0 && (
                  <ul className="mt-4 divide-y divide-[var(--border)] rounded-[9px] bg-[var(--bg-well)]/75 px-3.5">
                    {stage3Items.map(({ decision, question, reason }) => {
                      const canMoveBack =
                        reason === "Direct to call" && !asyncRoundDone;
                      return (
                        <li key={decision.id} className="br-keep-together py-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[13.5px] font-medium text-[var(--text)]">
                                {decision.title}
                              </span>
                              <span
                                className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  borderColor:
                                    reason === "Visual" || reason === "Direct to call"
                                      ? "var(--warn-border)"
                                      : "var(--border)",
                                  backgroundColor:
                                    reason === "Visual" || reason === "Direct to call"
                                      ? "var(--warn-bg)"
                                      : "var(--surface)",
                                  color:
                                    reason === "Visual" || reason === "Direct to call"
                                      ? "var(--accent-light)"
                                      : "var(--text-sec)",
                                }}
                              >
                                {reason}
                              </span>
                            </div>
                            {canMoveBack && (
                              <button
                                type="button"
                                onClick={() => restoreToQuickAsk(decision.id)}
                                className="br-no-print br-press -my-2 min-h-10 text-[11.5px] font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
                              >
                                Move to message list
                              </button>
                            )}
                          </div>
                          <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-sec)]">
                            {question}
                          </p>
                          <div className="br-no-print mt-2.5">
                            <CallAnswerInput
                              decision={decision}
                              draft={callDrafts[decision.id]}
                              error={callErrors[decision.id]}
                              onChange={(patch) => updateCallDraft(decision.id, patch)}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Extra details / unmatched notes -> Remarks section on the Brief */}
                <div className="br-no-print mt-4 border-t border-[var(--border)] pt-4">
                  <label
                    htmlFor="call-extra-details"
                    className="block text-[13px] font-medium text-[var(--text)]"
                  >
                    Anything else mentioned on the call?
                    <span className="ml-1.5 font-normal text-[var(--text-dim)]">
                      (optional)
                    </span>
                  </label>
                  <p className="mt-0.5 text-xs text-[var(--text-dim)]">
                    Details matching a brief field update it directly. Everything else goes in the brief under Remarks, where your client can read it.
                  </p>
                  <textarea
                    id="call-extra-details"
                    data-tour="call-notes"
                    value={extraCallDetails}
                    onChange={(e) => setExtraCallDetails(e.target.value)}
                    rows={2}
                    readOnly={busy === "call"}
                    name="call-extra"
                    maxLength={8000}
                    placeholder="e.g. Client prefers evening check-ins after 6 PM. Invoice split 50/50."
                    className="mt-2 w-full resize-none rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2.5 text-[13.5px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
                  />
                </div>

                {callWarnings.length > 0 && (
                  <p
                    role="alert"
                    className="br-no-print mt-3 flex items-center gap-1.5 text-xs"
                    style={{ color: "var(--warn)" }}
                  >
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    {sensitiveNotice(callWarnings)}
                  </p>
                )}

                <div className="br-no-print mt-4 flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="submit"
                    disabled={busy === "call" || callWarnings.length > 0}
                    data-tour="save-call"
                    className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-45"
                  >
                    {busy === "call" ? <Spinner /> : <Check className="h-4 w-4" strokeWidth={2.25} />}
                    {busy === "call" ? "Reading your notes…" : "Validate & update brief"}
                  </button>
                </div>

                <div className="br-print-only mt-5 border-t border-[var(--border)] pt-3">
                  <p className="text-xs">Call notes</p>
                  <div className="mt-2 h-24 rounded-[8px] border border-dashed border-[var(--border-strong)]" />
                </div>
              </form>
            </>
          )}

          <div className="br-no-print flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={() => (asyncRoundDone ? goStage("reply") : onBackToReview())}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              {asyncRoundDone ? "Back to review reply" : "Back to review"}
            </button>

            <button
              type="button"
              onClick={onGoToBrief}
              className="br-press inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
            >
              {allSettled ? "Open final brief" : "Open brief & edit remaining"}
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CallAnswerInput({
  decision,
  draft,
  error,
  onChange,
}: {
  decision: DecisionView;
  draft: CallDraft | undefined;
  error?: string;
  onChange: (patch: Partial<CallDraft>) => void;
}) {
  const [today] = useState(() => todayIso());
  const value = draft?.value ?? "";
  const extra = draft?.extra ?? "";
  const inputCls =
    "w-full min-w-0 rounded-[7px] border bg-[var(--bg-rail)] px-3 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none";
  const borderStyle = {
    borderColor: error ? "var(--danger-border)" : "var(--border-strong)",
  };

  const options = CHOICE_OPTIONS[decision.id];
  if (options) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {options.map((opt) => {
            const active = value === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ value: active ? "" : opt.value })}
                className={`br-press rounded-[7px] border px-3 py-1.5 text-xs font-medium ${
                  active
                    ? "border-[var(--accent-ring)] bg-[var(--accent-soft)] text-[var(--accent-light)]"
                    : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-soft)] hover:text-[var(--text)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <input
          type="text"
          value={extra}
          aria-label={`${decision.title} details`}
          onChange={(e) => onChange({ extra: e.target.value })}
          placeholder={
            decision.id === "hosting_accounts"
              ? "Extra note (optional, e.g. GoDaddy, Vercel)"
              : decision.id === "post_launch_support"
                ? "Extra note (optional, e.g. 3 months fixes)"
                : "Extra note (optional)"
          }
          className={inputCls}
          style={borderStyle}
        />
        {error && (
          <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
      </div>
    );
  }

  if (decision.id === "budget") {
    return (
      <div className="space-y-1">
        <div className="field-group flex items-center overflow-hidden rounded-[7px] border bg-[var(--bg-rail)]" style={borderStyle}>
          <span className="border-r border-[var(--border)] px-3 py-2 text-[13px] text-[var(--text-dim)]">
            ₹
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={value}
            aria-label={decision.title}
            onChange={(e) => onChange({ value: e.target.value })}
            placeholder="e.g. 45,000 or 40,000 – 60,000"
            className="w-full min-w-0 bg-transparent px-3 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none"
          />
        </div>
        {error && (
          <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
      </div>
    );
  }

  if (decision.id === "pages") {
    return (
      <div className="space-y-1">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_minmax(0,1fr)]">
          <input
            type="number"
            min={1}
            max={500}
            value={value}
            aria-label="Number of pages"
            onChange={(e) => onChange({ value: e.target.value })}
            placeholder="Count"
            className={inputCls}
            style={borderStyle}
          />
          <input
            type="text"
            value={extra}
            aria-label="Page names"
            onChange={(e) => onChange({ extra: e.target.value })}
            placeholder="Page names (optional: Home, Services…)"
            className={inputCls}
            style={{ borderColor: "var(--border-strong)" }}
          />
        </div>
        {error && (
          <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
      </div>
    );
  }

  if (decision.id === "deadline") {
    return (
      <div className="space-y-1">
        <input
          type="date"
          min={today}
          value={value}
          aria-label={decision.title}
          onChange={(e) => onChange({ value: e.target.value })}
          className={`${inputCls} max-w-[210px]`}
          style={{ ...borderStyle, colorScheme: "dark" }}
        />
        {error && (
          <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
      </div>
    );
  }

  if (decision.id in SHORT_PLACEHOLDERS) {
    return (
      <div className="space-y-1">
        <input
          type="text"
          value={value}
          aria-label={decision.title}
          onChange={(e) => onChange({ value: e.target.value })}
          placeholder={SHORT_PLACEHOLDERS[decision.id]}
          className={inputCls}
          style={borderStyle}
        />
        {error && (
          <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {decision.quickAnswers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {decision.quickAnswers.map((ans) => (
            <button
              key={ans}
              type="button"
              onClick={() => onChange({ value: ans })}
              className="br-press rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] text-[var(--text-sec)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              {ans}
            </button>
          ))}
        </div>
      )}
      <textarea
        rows={2}
        value={value}
        aria-label={decision.title}
        onChange={(e) => onChange({ value: e.target.value })}
        placeholder={DESCRIPTIVE_PLACEHOLDERS[decision.id] ?? "Type the agreed answer…"}
        className={`${inputCls} resize-y leading-relaxed`}
        style={borderStyle}
      />
      {error && (
        <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Proportional scope bar + 3 visual count tiles replacing boring verified/unverified lists.
 */
function VisualScopeSummary({
  confirmed,
  ruledOut,
  conflicts,
  forCall,
  callConfirmedDelta,
}: {
  confirmed: DecisionView[];
  ruledOut: number;
  conflicts: number;
  forCall: number;
  callConfirmedDelta: number | null;
}) {
  const total = Math.max(1, confirmed.length + ruledOut + conflicts + forCall);
  const settledPct = Math.round(((confirmed.length + ruledOut) / total) * 100);
  const [showAll, setShowAll] = useState(false);
  const visibleConfirmed = showAll ? confirmed : confirmed.slice(0, 4);
  const hiddenCount = confirmed.length - 4;

  return (
    <section
      aria-label="Scope progress summary"
      data-tour="settled"
      className="br-no-print rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-semibold text-[var(--text)] tabular-nums">
            {settledPct}% settled
          </span>
          {ruledOut > 0 && (
            <span className="text-xs text-[var(--text-dim)] tabular-nums">
              · {ruledOut} excluded
            </span>
          )}
          {callConfirmedDelta !== null && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor:
                  callConfirmedDelta > 0 ? "var(--ok-bg)" : "var(--warn-bg)",
                color: callConfirmedDelta > 0 ? "var(--ok)" : "var(--warn)",
              }}
            >
              {callConfirmedDelta > 0
                ? `+${callConfirmedDelta} from call`
                : "Call notes saved"}
            </span>
          )}
        </div>
        <span className="text-xs text-[var(--text-dim)] tabular-nums">
          {confirmed.length + ruledOut} of {total} decided
        </span>
      </div>

      {/* Stacked proportional status bar */}
      <div
        role="img"
        aria-label={`${confirmed.length} confirmed, ${ruledOut} excluded, ${conflicts} conflicts, ${forCall} left for a call`}
        className="mt-3 flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-[var(--bg-well)]"
      >
        {confirmed.length > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(confirmed.length / total) * 100}%`,
              backgroundColor: "var(--ok)",
            }}
          />
        )}
        {ruledOut > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(ruledOut / total) * 100}%`,
              backgroundColor: "var(--out)",
            }}
          />
        )}
        {conflicts > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(conflicts / total) * 100}%`,
              backgroundColor: "var(--clash)",
            }}
          />
        )}
        {forCall > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(forCall / total) * 100}%`,
              backgroundColor: "var(--ask)",
            }}
          />
        )}
      </div>

      {/* Three visual count tiles */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <div className="rounded-[9px] bg-[var(--ok-bg)] p-3">
          <p className="text-[11.5px] font-medium" style={{ color: "var(--ok)" }}>
            Confirmed
          </p>
          <p className="mt-0.5 text-[24px] leading-none font-semibold text-[var(--text)] tabular-nums">
            {confirmed.length}
          </p>
        </div>
        <div
          className="rounded-[9px] p-3"
          style={{
            backgroundColor:
              conflicts > 0 ? "var(--danger-bg)" : "var(--bg-well)",
          }}
        >
          <p
            className="text-[11.5px] font-medium"
            style={{ color: conflicts > 0 ? "var(--danger)" : "var(--text-dim)" }}
          >
            Conflicts
          </p>
          <p className="mt-0.5 text-[24px] leading-none font-semibold text-[var(--text)] tabular-nums">
            {conflicts}
          </p>
        </div>
        <div
          className="rounded-[9px] p-3"
          style={{
            backgroundColor: forCall > 0 ? "var(--warn-bg)" : "var(--bg-well)",
          }}
        >
          <p
            className="text-[11.5px] font-medium"
            style={{ color: forCall > 0 ? "var(--accent-light)" : "var(--text-dim)" }}
          >
            For call
          </p>
          <p className="mt-0.5 text-[24px] leading-none font-semibold text-[var(--text)] tabular-nums">
            {forCall}
          </p>
        </div>
      </div>

      {/* Compact confirmed list (glanceable, no full review controls) */}
      {confirmed.length > 0 && (
        <div className="mt-4 border-t border-[var(--border)] pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--text-sec)]">
              Confirmed ({confirmed.length})
            </p>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="-my-2 min-h-10 px-1 text-[11.5px] font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
              >
                {showAll ? "Show less" : `Show all ${confirmed.length}`}
              </button>
            )}
          </div>
          <ul className="mt-2 divide-y divide-[var(--border)] rounded-[9px] bg-[var(--bg-well)]/75 px-3">
            {visibleConfirmed.map((d) => (
              <li
                key={d.id}
                className="flex items-baseline justify-between gap-3 py-2 text-[12.5px]"
              >
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--text-sec)]">
                  <Check
                    className="h-3 w-3 shrink-0"
                    style={{ color: "var(--ok)" }}
                    strokeWidth={2.5}
                  />
                  {d.title}
                </span>
                <span className="min-w-0 text-right font-medium break-words text-[var(--text)]">
                  {d.briefLine}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
