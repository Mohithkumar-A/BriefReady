"use client";

import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  FolderPlus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { extractFindingsLocally } from "@/lib/analyzer";
import { deriveProject } from "@/lib/derive";
import { ingestFindingInputs } from "@/lib/rules";
import { SampleRequest } from "@/lib/samples";
import {
  AIReading,
  ConflictRecord,
  Message,
  Priority,
  Project,
  WorkspaceStore,
  WorkspaceStoreSchema,
} from "@/lib/schema";
import {
  createEmptyProject,
  downloadTextFile,
  generateSecureToken,
  loadWorkspace,
  makeId,
  saveWorkspace,
} from "@/lib/storage";
import { AskClientView } from "./AskClientView";
import { BrandMark } from "./BrandMark";
import { BriefView } from "./BriefView";
import { IntakeComposer } from "./IntakeComposer";
import { SourceTranscript } from "./SourceTranscript";
import { VerificationLedger } from "./VerificationLedger";

type StepKey = "review" | "ask" | "brief";
const STEP_ORDER: Record<StepKey, number> = { review: 0, ask: 1, brief: 2 };

const EMPTY_STORE: WorkspaceStore = {
  version: 1,
  activeProjectId: null,
  projects: [],
};

const emptySubscribe = () => () => {};

export function BriefReadyApp() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [store, setStore] = useState<WorkspaceStore>(() =>
    typeof window !== "undefined" ? loadWorkspace().store : EMPTY_STORE
  );
  const [corruptedRaw, setCorruptedRaw] = useState<string | null>(() =>
    typeof window !== "undefined" ? loadWorkspace().corruptedRaw : null
  );
  const [step, setStep] = useState<StepKey>("review");
  const [stepDir, setStepDir] = useState<"forward" | "back">("forward");
  const [askMode, setAskMode] = useState<"message" | "link" | "followup">("message");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeDecisionId, setActiveDecisionId] = useState<string | null>(null);
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Sliding active pill measurement for desktop 3-step nav
  const navRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Record<StepKey, HTMLButtonElement | null>>({
    review: null,
    ask: null,
    brief: null,
  });
  const [pill, setPill] = useState<{ x: number; w: number }>({ x: 0, w: 0 });

  useEffect(() => {
    if (!hydrated) return;
    saveWorkspace(store);
  }, [store, hydrated]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2100);
  }, []);

  const activeProject = useMemo(
    () => store.projects.find((p) => p.id === store.activeProjectId) ?? null,
    [store]
  );

  const derived = useMemo(
    () => (activeProject ? deriveProject(activeProject) : null),
    [activeProject]
  );

  // Update sliding pill position whenever active step or project changes
  useEffect(() => {
    if (!activeProject) return;
    const btn = tabRefs.current[step];
    const container = navRef.current;
    if (!btn || !container) return;
    const cRect = container.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    setPill({ x: bRect.left - cRect.left, w: bRect.width });
  }, [step, activeProject, derived?.openConflicts.length]);

  function goToStep(next: StepKey, modeOverride?: "message" | "link" | "followup") {
    if (modeOverride) setAskMode(modeOverride);
    if (next !== step) {
      setStepDir(STEP_ORDER[next] > STEP_ORDER[step] ? "forward" : "back");
      setStep(next);
    }
  }

  function updateActiveProject(updater: (p: Project) => Project) {
    setStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === prev.activeProjectId
          ? { ...updater(p), updatedAt: new Date().toISOString() }
          : p
      ),
    }));
  }

  function handleAnalyzeInitial(
    rawText: string,
    options: { title: string; isDesignWork: boolean; manualMode: boolean }
  ) {
    setIsAnalyzing(true);
    const delay = options.manualMode ? 0 : 180;

    setTimeout(() => {
      const base = createEmptyProject(options.title, options.isDesignWork);
      const msg: Message = {
        id: makeId("msg"),
        kind: "initial",
        label: "Initial request",
        rawText,
        createdAt: new Date().toISOString(),
        analyzedMode: options.manualMode ? "manual_fallback" : "local_demo",
      };

      const extracted = options.manualMode ? [] : extractFindingsLocally(rawText);
      const { stored, discardedCount } = ingestFindingInputs(
        extracted,
        msg,
        "ai",
        () => makeId("f")
      );

      const newProj: Project = { ...base, messages: [msg], findings: stored };
      setStore((prev) => ({
        version: 1,
        activeProjectId: newProj.id,
        projects: [newProj, ...prev.projects],
      }));
      setStep("review");
      setStepDir("forward");
      setIsAnalyzing(false);
      setActiveDecisionId(null);
      setActiveFindingId(null);

      if (options.manualMode) showToast("Manual mode ready");
      else if (discardedCount > 0) showToast(`Checked (${discardedCount} dropped)`);
      else showToast("Request checked");
    }, delay);
  }

  function handleLoadSample(sample: SampleRequest) {
    const base = createEmptyProject(sample.title, sample.isDesignWork);
    const msg: Message = {
      id: makeId("msg"),
      kind: "initial",
      label: "Initial request (sample)",
      rawText: sample.text,
      createdAt: new Date().toISOString(),
      analyzedMode: "local_demo",
    };
    const extracted = extractFindingsLocally(sample.text);
    const { stored } = ingestFindingInputs(extracted, msg, "ai", () => makeId("f"));
    const newProj: Project = {
      ...base,
      isSample: true,
      sampleLabel: sample.tag,
      messages: [msg],
      findings: stored,
    };
    setStore((prev) => ({
      version: 1,
      activeProjectId: newProj.id,
      projects: [newProj, ...prev.projects],
    }));
    setStep("review");
    setStepDir("forward");
    setActiveDecisionId(null);
    setActiveFindingId(null);
    showToast(`Loaded: ${sample.title}`);
  }

  async function handleImportFile(file: File) {
    try {
      const content = await file.text();
      const parsed = JSON.parse(content);
      const result = WorkspaceStoreSchema.safeParse(parsed);
      if (result.success) {
        setStore(result.data);
        setStep("review");
        showToast("Project imported");
        return;
      }
      showToast("Invalid BriefReady file");
    } catch {
      showToast("Could not read file");
    }
  }

  function handleExportActive() {
    if (!activeProject) return;
    const single: WorkspaceStore = {
      version: 1,
      activeProjectId: activeProject.id,
      projects: [activeProject],
    };
    const safeName = activeProject.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    downloadTextFile(
      `briefready-${safeName || "project"}.json`,
      JSON.stringify(single, null, 2)
    );
    showToast("Exported JSON");
  }

  function handleNewProject() {
    setStore((prev) => ({ ...prev, activeProjectId: null }));
    setStep("review");
    setMenuOpen(false);
    setActiveDecisionId(null);
    setActiveFindingId(null);
  }

  function handleDeleteProject(projectId: string) {
    setStore((prev) => {
      const next = prev.projects.filter((p) => p.id !== projectId);
      return {
        version: 1,
        activeProjectId:
          prev.activeProjectId === projectId ? next[0]?.id ?? null : prev.activeProjectId,
        projects: next,
      };
    });
    setMenuOpen(false);
    showToast("Project deleted");
  }

  function handleJumpToFinding(decisionId: string, findingId: string) {
    setActiveDecisionId(decisionId);
    setActiveFindingId(findingId);

    const pulse = (el: Element | null) => {
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("br-jump-pulse");
      void (el as HTMLElement).offsetWidth;
      el.classList.add("br-jump-pulse");
    };

    pulse(document.querySelector(`[data-finding-id="${findingId}"]`));
    pulse(document.querySelector(`[data-decision-id="${decisionId}"]`));
  }

  function handleAddManualFinding(payload: {
    messageId: string;
    line: number;
    quote: string;
    decision: string;
    reading: AIReading;
  }) {
    if (!activeProject) return;
    const msg = activeProject.messages.find((m) => m.id === payload.messageId);
    if (!msg) return;
    const { stored } = ingestFindingInputs(
      [
        {
          line: payload.line,
          quote: payload.quote,
          decision: payload.decision,
          reading: payload.reading,
          label: payload.quote,
        },
      ],
      msg,
      "manual",
      () => makeId("f")
    );
    if (stored.length === 0) {
      showToast("Select whole words inside one line");
      return;
    }
    updateActiveProject((p) => ({ ...p, findings: [...p.findings, ...stored] }));
    showToast("Added by you");
  }

  function handleAddFollowUp(rawText: string, kind: "follow_up" | "call_notes") {
    if (!activeProject) return;
    const idx = activeProject.messages.length + 1;
    const msg: Message = {
      id: makeId("msg"),
      kind,
      label: kind === "call_notes" ? `Call notes #${idx}` : `Follow-up #${idx}`,
      rawText,
      createdAt: new Date().toISOString(),
      analyzedMode: "local_demo",
    };
    const extracted = extractFindingsLocally(rawText);
    const { stored } = ingestFindingInputs(extracted, msg, "ai", () => makeId("f"));
    updateActiveProject((p) => ({
      ...p,
      messages: [...p.messages, msg],
      findings: [...p.findings, ...stored],
    }));
    showToast(stored.length > 0 ? `Merged ${stored.length} phrases` : "Saved follow-up");
  }

  function handleResolveConflict(
    conflict: ConflictRecord,
    resolution: "keep_a" | "keep_b" | "keep_tbc",
    note?: string
  ) {
    updateActiveProject((p) => ({
      ...p,
      choices: [
        ...p.choices,
        {
          id: makeId("ch"),
          type: "resolve_conflict",
          decision: conflict.decision,
          resolution,
          keepFindingId:
            resolution === "keep_a"
              ? conflict.findingA.id
              : resolution === "keep_b"
                ? conflict.findingB.id
                : undefined,
          supersededFindingId:
            resolution === "keep_a"
              ? conflict.findingB.id
              : resolution === "keep_b"
                ? conflict.findingA.id
                : undefined,
          note: note?.trim() || undefined,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    showToast("Conflict updated");
  }

  async function handleCreateClientLink(
    questionDecisions: string[],
    includeSketches: boolean
  ): Promise<string> {
    const { rawToken, tokenHash, tokenPreview } = await generateSecureToken();
    const now = new Date();
    const expires = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    updateActiveProject((p) => ({
      ...p,
      clientLinks: [
        {
          id: makeId("lnk"),
          tokenPreview,
          tokenHash,
          questionDecisions,
          includeSketches,
          createdAt: now.toISOString(),
          expiresAt: expires.toISOString(),
          revokedAt: null,
          submittedAt: null,
        },
        ...p.clientLinks,
      ],
    }));
    return rawToken;
  }

  function handleClientSubmitAnswers(
    linkId: string,
    answers: Array<{ decision: string; text: string }>,
    traits: Record<string, Record<string, "like" | "dislike" | "neutral">>
  ) {
    const now = new Date().toISOString();
    updateActiveProject((p) => {
      const nextChoices = [...p.choices];
      for (const a of answers) {
        nextChoices.push({
          id: makeId("ch"),
          type: "client_confirm_answer",
          decision: a.decision,
          answerText: a.text,
          createdAt: now,
        });
      }
      for (const [sketchId, map] of Object.entries(traits)) {
        for (const [traitId, stance] of Object.entries(map)) {
          nextChoices.push({
            id: makeId("ch"),
            type: "visual_trait_mark",
            sketchId,
            traitId,
            stance,
            actor: "client",
            createdAt: now,
          });
        }
      }
      return {
        ...p,
        choices: nextChoices,
        clientLinks: p.clientLinks.map((l) =>
          l.id === linkId ? { ...l, submittedAt: now } : l
        ),
      };
    });
  }

  const steps: Array<{ key: StepKey; label: string; badge?: number }> = [
    { key: "review", label: "Review" },
    {
      key: "ask",
      label: "Ask client",
      badge: derived?.openConflicts.length || undefined,
    },
    { key: "brief", label: "Brief" },
  ];

  const slideClass = stepDir === "forward" ? "br-slide-forward" : "br-slide-back";

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[var(--bg)]">
      {/* Feather-light 3-step workspace bar */}
      <header className="br-no-print sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg-rail)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-[52px] max-w-[1400px] items-center justify-between gap-2 px-4 sm:px-5">
          {/* Left: brand + project switcher */}
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={handleNewProject}
              className="br-press inline-flex shrink-0 items-center gap-2 text-[14.5px] font-semibold tracking-[-0.02em] text-[var(--text)]"
            >
              <BrandMark className="h-[19px] w-[19px]" />
              <span>BriefReady</span>
            </button>

            {store.projects.length > 0 && (
              <div ref={menuRef} className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="br-press br-btn-subtle inline-flex max-w-[130px] items-center gap-1 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium text-[var(--text-soft)] sm:max-w-[240px] sm:px-2.5"
                >
                  <span className="truncate">
                    {activeProject?.title ?? "New request"}
                  </span>
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 text-[var(--text-dim)]"
                    strokeWidth={1.75}
                  />
                </button>

                <div
                  role="menu"
                  data-open={menuOpen}
                  className="br-popover absolute left-0 top-[calc(100%+6px)] z-50 w-[264px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)]"
                  style={{ transformOrigin: "top left" }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleNewProject}
                    className="br-press br-btn-ghost flex w-full items-center gap-2 rounded-[7px] px-2.5 py-2 text-left text-xs font-medium text-[var(--accent-light)]"
                  >
                    <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    New request
                  </button>
                  <div className="my-1 border-t border-[var(--border)]" />
                  <div className="max-h-[240px] overflow-y-auto">
                    {store.projects.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-1 rounded-[7px] px-1 hover:bg-white/[0.04]"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setStore((prev) => ({
                              ...prev,
                              activeProjectId: p.id,
                            }));
                            setMenuOpen(false);
                            setStep("review");
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-2 text-left text-xs text-[var(--text-soft)]"
                        >
                          <FileText
                            className="h-3.5 w-3.5 shrink-0 text-[var(--text-dim)]"
                            strokeWidth={1.75}
                          />
                          <span className="truncate">{p.title}</span>
                          {p.id === activeProject?.id && (
                            <Check
                              className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                              strokeWidth={2}
                            />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProject(p.id)}
                          aria-label={`Delete ${p.title}`}
                          className="br-press rounded-[5px] p-1 text-[var(--text-dim)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Center: 3-step guided nav with GPU sliding pill indicator */}
          {activeProject && (
            <nav
              ref={navRef}
              aria-label="Workflow steps"
              className="relative hidden items-center rounded-[8px] border border-[var(--border)] bg-[var(--bg-well)] p-0.5 md:flex"
            >
              {pill.w > 0 && (
                <span
                  aria-hidden="true"
                  className="br-tab-indicator pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]"
                  style={{
                    width: `${pill.w}px`,
                    transform: `translateX(${pill.x}px)`,
                  }}
                />
              )}
              {steps.map((s) => {
                const active = step === s.key;
                return (
                  <button
                    key={s.key}
                    ref={(el) => {
                      tabRefs.current[s.key] = el;
                    }}
                    type="button"
                    onClick={() => goToStep(s.key)}
                    aria-current={active ? "step" : undefined}
                    className="relative z-10 inline-flex items-center gap-1.5 rounded-[6px] px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150"
                    style={{
                      color: active ? "var(--text)" : "var(--text-sec)",
                    }}
                  >
                    <span>{s.label}</span>
                    {s.badge !== undefined && (
                      <span
                        className="rounded-full px-1.5 font-mono text-[10px] tabular-nums"
                        style={{
                          backgroundColor: "var(--danger-bg)",
                          color: "var(--danger)",
                        }}
                      >
                        {s.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right: quiet readiness badge only when active */}
          <div className="flex shrink-0 items-center">
            {derived && (
              <button
                type="button"
                onClick={() => goToStep(derived.readyToQuote ? "brief" : "ask")}
                className="br-press inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-xs font-medium whitespace-nowrap"
                style={{
                  color: derived.readyToQuote ? "var(--ok)" : "var(--warn)",
                  backgroundColor: derived.readyToQuote
                    ? "var(--ok-bg)"
                    : "var(--warn-bg)",
                  borderColor: derived.readyToQuote
                    ? "var(--ok-border)"
                    : "var(--warn-border)",
                }}
              >
                {derived.readyToQuote ? (
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                <span className="hidden sm:inline">{derived.readinessLabel}</span>
                <span className="sm:hidden">
                  {derived.readyToQuote
                    ? "Ready"
                    : `${derived.readinessBlockers.length} open`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile 3-step bar */}
        {activeProject && (
          <nav
            aria-label="Workflow steps"
            className="grid grid-cols-3 gap-1 border-t border-[var(--border)] px-3 py-1.5 md:hidden"
          >
            {steps.map((s) => {
              const active = step === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => goToStep(s.key)}
                  className="br-press rounded-[6px] px-2 py-1.5 text-center text-xs font-medium whitespace-nowrap"
                  style={{
                    backgroundColor: active ? "var(--surface)" : "transparent",
                    color: active ? "var(--text)" : "var(--text-sec)",
                  }}
                >
                  {s.label}
                  {s.badge ? ` (${s.badge})` : ""}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main className="flex-1">
        {!hydrated ? (
          <div className="mx-auto max-w-[760px] px-5 pt-16">
            <div className="h-8 w-56 rounded-[8px] bg-[var(--surface)]" />
            <div className="mt-3 h-4 w-80 max-w-full rounded-[6px] bg-[var(--bg-panel)]" />
            <div className="mt-7 h-44 w-full rounded-[12px] border border-[var(--border)] bg-[var(--bg-well)]" />
          </div>
        ) : !activeProject || !derived ? (
          <IntakeComposer
            onAnalyze={handleAnalyzeInitial}
            onLoadSample={handleLoadSample}
            onImportFile={handleImportFile}
            isAnalyzing={isAnalyzing}
            corruptedRaw={corruptedRaw}
            onDownloadCorrupted={() => {
              if (corruptedRaw) {
                downloadTextFile("briefready-damaged-backup.json", corruptedRaw);
              }
            }}
            onDismissCorrupted={() => setCorruptedRaw(null)}
          />
        ) : step === "review" ? (
          <div
            key="review"
            className={`${slideClass} mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-5`}
          >
            {/* Single calm summary strip + ONE clear next action */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13.5px] text-[var(--text-sec)]">
                <span className="font-medium text-[var(--text)]">
                  {derived.counts.confirmed} confirmed
                </span>
                {" · "}
                {derived.counts.unclear} unclear
                {" · "}
                {derived.counts.missing} missing
                {derived.counts.conflicts > 0 && (
                  <>
                    {" · "}
                    <span style={{ color: "var(--danger)" }}>
                      {derived.counts.conflicts}{" "}
                      {derived.counts.conflicts === 1 ? "conflict" : "conflicts"}
                    </span>
                  </>
                )}
              </p>

              <button
                type="button"
                onClick={() =>
                  goToStep(
                    derived.readyToQuote ? "brief" : "ask",
                    derived.topQuestions.length > 0 ? "message" : "followup"
                  )
                }
                className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[#08080a]"
              >
                {derived.readyToQuote
                  ? "Next: Brief"
                  : `Next: Ask client (${derived.topQuestions.length})`}
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(300px,42%)_minmax(0,58%)] lg:items-start">
              <div className="min-w-0 lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto">
                <SourceTranscript
                  messages={activeProject.messages}
                  derived={derived}
                  customDecisions={activeProject.customDecisions}
                  activeDecisionId={activeDecisionId}
                  activeFindingId={activeFindingId}
                  onSelectFinding={handleJumpToFinding}
                  onAddManualFinding={handleAddManualFinding}
                />
              </div>

              <VerificationLedger
                derived={derived}
                activeDecisionId={activeDecisionId}
                onSelectDecision={(id) => setActiveDecisionId(id)}
                onJumpToFinding={handleJumpToFinding}
                onSetStatus={(decisionId, status, value, note) => {
                  updateActiveProject((p) => ({
                    ...p,
                    choices: [
                      ...p.choices,
                      {
                        id: makeId("ch"),
                        type: "set_status",
                        decision: decisionId,
                        status,
                        value,
                        note,
                        actor: "freelancer",
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  }));
                  showToast(
                    status === "confirmed"
                      ? "Saved as Added by you"
                      : status === "ruled_out"
                        ? "Moved to Out of scope"
                        : "Marked unclear"
                  );
                }}
                onRemoveFinding={(findingId) => {
                  updateActiveProject((p) => ({
                    ...p,
                    choices: [
                      ...p.choices,
                      {
                        id: makeId("ch"),
                        type: "remove_finding",
                        findingId,
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  }));
                  showToast("Phrase removed");
                }}
                onResolveConflict={handleResolveConflict}
                onAddCustomDecision={(title, priority: Priority, question) => {
                  updateActiveProject((p) => ({
                    ...p,
                    customDecisions: [
                      ...p.customDecisions,
                      {
                        id: `custom:${makeId("dec")}`,
                        title,
                        priority,
                        question,
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  }));
                  showToast(`Added ${title}`);
                }}
              />
            </div>
          </div>
        ) : step === "ask" ? (
          <div key="ask" className={slideClass}>
            <AskClientView
              project={activeProject}
              derived={derived}
              initialMode={askMode}
              onBackToReview={() => goToStep("review")}
              onGoToBrief={() => goToStep("brief")}
              onAddFollowUp={handleAddFollowUp}
              onResolveConflict={handleResolveConflict}
              onCreateLink={handleCreateClientLink}
              onRevokeLink={(linkId) => {
                updateActiveProject((p) => ({
                  ...p,
                  clientLinks: p.clientLinks.map((l) =>
                    l.id === linkId
                      ? { ...l, revokedAt: new Date().toISOString() }
                      : l
                  ),
                }));
                showToast("Link deleted");
              }}
              onClientSubmitAnswers={handleClientSubmitAnswers}
              onMarkTrait={(sketchId, traitId, stance) =>
                updateActiveProject((p) => ({
                  ...p,
                  choices: [
                    ...p.choices,
                    {
                      id: makeId("ch"),
                      type: "visual_trait_mark",
                      sketchId,
                      traitId,
                      stance,
                      actor: "freelancer",
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }))
              }
              onToast={showToast}
            />
          </div>
        ) : (
          <div key="brief" className={slideClass}>
            <BriefView
              key={activeProject.id}
              project={activeProject}
              derived={derived}
              onRenameProject={(title) =>
                updateActiveProject((p) => ({ ...p, title }))
              }
              onUpdateBriefSummary={(briefSummary) =>
                updateActiveProject((p) => ({ ...p, briefSummary }))
              }
              onAddBriefSection={(heading, body) =>
                updateActiveProject((p) => ({
                  ...p,
                  briefSections: [
                    ...(p.briefSections ?? []),
                    { id: makeId("sec"), heading, body },
                  ],
                }))
              }
              onUpdateBriefSection={(id, patch) =>
                updateActiveProject((p) => ({
                  ...p,
                  briefSections: (p.briefSections ?? []).map((sec) =>
                    sec.id === id ? { ...sec, ...patch } : sec
                  ),
                }))
              }
              onDeleteBriefSection={(id) =>
                updateActiveProject((p) => ({
                  ...p,
                  briefSections: (p.briefSections ?? []).filter(
                    (sec) => sec.id !== id
                  ),
                }))
              }
              onAddBriefNote={(text, targetDecisionId) =>
                updateActiveProject((p) => ({
                  ...p,
                  briefNotes: [
                    {
                      id: makeId("note"),
                      text,
                      targetDecisionId,
                      createdAt: new Date().toISOString(),
                    },
                    ...(p.briefNotes ?? []),
                  ],
                }))
              }
              onDeleteBriefNote={(id) =>
                updateActiveProject((p) => ({
                  ...p,
                  briefNotes: (p.briefNotes ?? []).filter((n) => n.id !== id),
                }))
              }
              onEditBriefLine={(decision, text) =>
                updateActiveProject((p) => ({
                  ...p,
                  choices: [
                    ...p.choices,
                    {
                      id: makeId("ch"),
                      type: "edit_brief_line",
                      decision,
                      text,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }))
              }
              onToggleChecklist={(itemId, checked) =>
                updateActiveProject((p) => ({
                  ...p,
                  choices: [
                    ...p.choices,
                    {
                      id: makeId("ch"),
                      type: "toggle_checklist",
                      itemId,
                      checked,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }))
              }
              onAddChecklistItem={(label) =>
                updateActiveProject((p) => ({
                  ...p,
                  choices: [
                    ...p.choices,
                    {
                      id: makeId("ch"),
                      type: "add_checklist_item",
                      itemId: makeId("chk"),
                      label,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }))
              }
              onExportJson={handleExportActive}
              onOpenAsk={() => goToStep("ask", "message")}
              onToast={showToast}
            />
          </div>
        )}
      </main>

      <footer className="br-no-print border-t border-[var(--border)] bg-[var(--bg-rail)]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs text-[var(--text-dim)]">
          <span>AI finds phrases. Code checks every label.</span>
          <span>BriefReady · Team arewe</span>
        </div>
      </footer>

      <div
        role="status"
        aria-live="polite"
        data-open={Boolean(toast)}
        className="br-toast br-no-print fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-[9px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--text)] shadow-[0_12px_32px_rgba(0,0,0,0.5)]"
      >
        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ok)]" strokeWidth={2.25} />
        <span>{toast}</span>
      </div>
    </div>
  );
}
