"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { deriveProject } from "@/lib/derive";
import { buildProject } from "@/lib/project";
import { DerivedProject, Project, WorkspaceStoreSchema } from "@/lib/schema";
import { downloadTextFile, mergeImported } from "@/lib/storage";
import { workspace } from "@/lib/workspace";
import { linkApi, readBasic, readMore, staysPrivate } from "@/lib/api";
import { clearTabData } from "@/lib/drafts";
import { Walkthrough } from "./Walkthrough";
import { AppHeader, Step } from "./AppHeader";
import { AskClientView } from "./AskClientView";
import { BriefView } from "./BriefView";
import { CheckScreen } from "./CheckScreen";
import { IntakeComposer } from "./IntakeComposer";
import { useClientAnswers } from "./useClientAnswers";
import { addFindings, ProjectActions, useProjectActions } from "./useProjectActions";

const MAX_FILE_BYTES = 5_000_000;

/**
 * The step lives in the address (#check, #ask, #brief), so the browser's own
 * Back button moves one step back instead of leaving the site.
 */
function subscribeStep(listener: () => void) {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
}

function readStep(): Step {
  const hash = window.location.hash.slice(1);
  return hash === "check" || hash === "ask" || hash === "brief" ? hash : "start";
}

function goTo(step: Step) {
  const target = step === "start" ? "" : `#${step}`;
  if (window.location.hash !== target) {
    window.history.pushState(null, "", `${window.location.pathname}${target}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  window.scrollTo({ top: 0 });
}

function openProject(id: string, step: Step = "check") {
  workspace.update((s) => ({ ...s, activeProjectId: id }));
  goTo(step);
}

function addProject(project: Project) {
  workspace.update((s) => ({
    version: 1,
    activeProjectId: project.id,
    projects: [project, ...s.projects],
  }));
  goTo("check");
}

function saveFile(project: Project) {
  const name = project.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  downloadTextFile(
    `briefready-${name || "project"}.json`,
    JSON.stringify({ version: 1, activeProjectId: project.id, projects: [project] }, null, 2)
  );
}

interface Toast {
  text: string;
  undo?: () => void;
}

/** Long enough for "Undo" to disappear first. */
const UNDO_MS = 6_500;

/** Takes the project's links off the server too, unless the deletion is undone. */
function eraseLinksLater(project: Project): () => void {
  const keys = project.clientLinks.flatMap((l) => (l.ownerKey && !l.revokedAt ? [l.ownerKey] : []));
  if (keys.length === 0) return () => {};
  const erase = () => {
    cancel();
    keys.forEach((key) => void linkApi.delete(key).catch(() => {}));
  };
  const timer = setTimeout(erase, UNDO_MS);
  const cancel = () => {
    clearTimeout(timer);
    window.removeEventListener("pagehide", erase);
  };
  window.addEventListener("pagehide", erase);
  return cancel;
}

export function BriefReadyApp({ reader }: { reader: string | null }) {
  const { store, damagedRaw, saveFailed } = useSyncExternalStore(
    workspace.subscribe,
    workspace.getSnapshot,
    workspace.getServerSnapshot
  );
  const wanted = useSyncExternalStore<Step>(subscribeStep, readStep, () => "start");
  const fileRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [toast, setToast] = useState<Toast | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  /** The project whose message the AI is still reading. */
  const [readingId, setReadingId] = useState<string | null>(null);
  /** Until when the last notice offers "Undo", which nothing may push away. */
  const undoUntil = useRef(0);

  const project = store.projects.find((p) => p.id === store.activeProjectId) ?? null;
  const derived = useMemo(() => (project ? deriveProject(project) : null), [project]);
  const step: Step = project ? wanted : "start";

  const say = useCallback((text: string, undo?: () => void) => {
    setToast({ text, undo });
    setToastOpen(true);
    clearTimeout(timer.current);
    undoUntil.current = undo ? Date.now() + 6000 : 0;
    timer.current = setTimeout(() => setToastOpen(false), undo ? 6000 : 2600);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Moving on by hand also puts away the last notice. */
  const go = useCallback((to: Step) => {
    setToastOpen(false);
    goTo(to);
  }, []);

  async function openFile(file: File) {
    if (file.size > MAX_FILE_BYTES) {
      say("This file is too large to be a BriefReady project");
      return;
    }
    try {
      const result = WorkspaceStoreSchema.safeParse(JSON.parse(await file.text()));
      if (!result.success || result.data.projects.length === 0) {
        say("This is not a BriefReady project file");
        return;
      }
      let added = 0;
      workspace.update((s) => {
        const merged = mergeImported(s, result.data);
        added = merged.added;
        return merged.store;
      });
      goTo("check");
      say(added === 0 ? "You already have this project" : "Project opened");
    } catch {
      say("This is not a BriefReady project file");
    }
  }

  /** For news that nobody asked for: it waits until "Undo" is gone. */
  const sayQuietly = useCallback(
    (text: string) => {
      const later = () => {
        const wait = undoUntil.current - Date.now();
        if (wait > 0) setTimeout(later, wait + 200);
        else say(text);
      };
      later();
    },
    [say]
  );

  /** The built-in reader's result shows at once. The AI adds what was missed. */
  async function startReading(text: string, isDesignWork: boolean) {
    const basic = readBasic(text);
    const project = buildProject(text, { isDesignWork, reading: basic });
    addProject(project);
    if (!reader) return;
    if (staysPrivate(text)) {
      say("Kept in this browser, because it looks like it contains private details.");
      return;
    }
    say("Checked. AI is reading it too…");
    setReadingId(project.id);
    const more = await readMore(text, basic);
    setReadingId((id) => (id === project.id ? null : id));
    if (!more) {
      sayQuietly("The AI is busy. Look for anything that was missed.");
      return;
    }
    const added = addFindings(project.id, project.messages[0].id, more);
    if (added === null) return;
    const doubted = more.doubted.length;
    const news = [
      added > 0 ? `found ${added} more ${added === 1 ? "point" : "points"}` : null,
      doubted > 0 ? `was not sure about ${doubted}` : null,
    ].filter(Boolean);
    sayQuietly(news.length > 0 ? `AI ${news.join(" and ")}` : "AI read it too. Nothing was missed.");
  }

  function deleteProject(id: string) {
    const index = store.projects.findIndex((p) => p.id === id);
    const gone = store.projects[index];
    if (!gone) return;
    const wasActive = store.activeProjectId === id;
    workspace.update((s) => ({
      ...s,
      activeProjectId: wasActive ? null : s.activeProjectId,
      projects: s.projects.filter((p) => p.id !== id),
    }));
    if (wasActive) goTo("start");
    const restoreTabData = clearTabData(id);
    const keepLinks = eraseLinksLater(gone);
    say(`“${gone.title}” deleted`, () => {
      restoreTabData();
      keepLinks();
      workspace.update((s) => {
        const projects = [...s.projects];
        projects.splice(index, 0, gone);
        return { ...s, projects };
      });
    });
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <AppHeader
        step={step}
        project={project}
        projects={store.projects}
        onGo={go}
        onNew={() => {
          goTo("start");
          requestAnimationFrame(() => document.getElementById("briefready-request-input")?.focus());
        }}
        onOpenProject={(id) => {
                openProject(id);
        }}
        onOpenFile={() => fileRef.current?.click()}
        onSaveFile={() => project && saveFile(project)}
        onDelete={deleteProject}
      />
      <input
        ref={fileRef}
        type="file"
        name="project-file"
        accept="application/json,.json"
        aria-label="Open a saved project file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void openFile(file);
        }}
      />

      {saveFailed && (
        <p role="alert" className="br-no-print bg-clash-bg px-4 py-3 text-center">
          Your browser is not saving this work. Use &ldquo;Save this project as a file&rdquo; in the
          project menu before you close the page.
        </p>
      )}

      <main className="flex-1">
        {step === "start" || !project || !derived ? (
          <IntakeComposer
            isAnalyzing={false}
            reader={reader}
            corruptedRaw={damagedRaw}
            onAnalyze={(text, options) => void startReading(text, options.isDesignWork)}
            onLoadSample={(sample) => {
              addProject(buildProject(sample.text, { sample }));
            }}
            onImportFile={(file) => void openFile(file)}
            onDownloadCorrupted={() =>
              damagedRaw && downloadTextFile("briefready-damaged-copy.txt", damagedRaw, "text/plain")
            }
            onDismissCorrupted={workspace.dismissDamaged}
          />
        ) : (
          <OpenProject
            key={project.id}
            step={step}
            project={project}
            derived={derived}
            say={say}
            sayQuietly={sayQuietly}
            aiOn={reader !== null}
            aiReading={readingId === project.id}
            onGo={go}
          />
        )}
      </main>
      {/* The Ask screen has three stages and explains each one itself. */}
      {step !== "ask" && <Walkthrough key={step} screen={step} />}

      <div
        role="status"
        data-open={toastOpen}
        className="toast br-no-print fixed bottom-4 left-4 right-4 z-50 flex items-center gap-3 rounded-lg bg-paper px-4 py-2.5 font-medium text-ink shadow-xl sm:bottom-5 sm:left-auto sm:right-5 sm:w-max sm:max-w-[min(26rem,calc(100vw-2.5rem))]"
      >
        <span className="min-w-0 break-words">{toast?.text}</span>
        {toast?.undo && toastOpen && (
          <button
            type="button"
            onClick={() => {
              toast.undo?.();
              setToastOpen(false);
            }}
            className="min-h-11 rounded-lg px-3 font-bold underline underline-offset-4"
          >
            Undo
          </button>
        )}
      </div>
    </div>
  );
}

const STEP_ORDER: Step[] = ["start", "check", "ask", "brief"];

function OpenProject({
  step,
  project,
  derived,
  say,
  sayQuietly,
  aiOn,
  aiReading,
  onGo,
}: {
  step: Step;
  project: Project;
  derived: DerivedProject;
  sayQuietly: (text: string) => void;
  say: (text: string, undo?: () => void) => void;
  aiOn: boolean;
  aiReading: boolean;
  onGo: (step: Step) => void;
}) {
  const actions = useProjectActions(project.id);
  useClientAnswers(project, step === "ask", sayQuietly);
  const [shown, setShown] = useState({ step, forward: true, first: true });
  if (shown.step !== step) {
    setShown({
      step,
      forward: STEP_ORDER.indexOf(step) > STEP_ORDER.indexOf(shown.step),
      first: false,
    });
  }
  const pageRef = useRef<HTMLDivElement>(null);
  // Keyboard and screen-reader users start each step at its heading.
  useEffect(() => {
    const heading = pageRef.current?.querySelector<HTMLElement>("h1");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [step]);
  return (
    <div key={step} ref={pageRef} className={shown.first ? "enter" : shown.forward ? "enter-next" : "enter-back"}>
      <StepPage
        step={step}
        project={project}
        derived={derived}
        actions={actions}
        say={say}
        aiOn={aiOn}
        aiReading={aiReading}
        onGo={onGo}
      />
    </div>
  );
}

function StepPage({
  step,
  project,
  derived,
  actions,
  say,
  aiOn,
  aiReading,
  onGo,
}: {
  step: Step;
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  say: (text: string, undo?: () => void) => void;
  aiOn: boolean;
  aiReading: boolean;
  onGo: (step: Step) => void;
}) {
  if (step === "check") {
    return (
      <CheckScreen
        project={project}
        derived={derived}
        actions={actions}
        aiReading={aiReading}
        startInList={project.messages.every((m) => m.analyzedMode === "manual_fallback")}
        onAsk={() => onGo("ask")}
        onBrief={() => onGo("brief")}
        say={say}
      />
    );
  }
  if (step === "ask") {
    return (
      <AskClientView
        project={project}
        derived={derived}
        onBackToReview={() => onGo("check")}
        onGoToBrief={() => onGo("brief")}
        onRead={actions.read}
        aiOn={aiOn}
        onAddFollowUp={actions.addReply}
        onAddRemarks={actions.addRemarks}
        onAnswer={(decision, text) => actions.setStatus(decision, "confirmed", text)}
        onResolveConflict={actions.resolveConflict}
        onCreateLink={actions.createLink}
        onRevokeLink={actions.deleteLink}
        onRouteToCall={actions.routeToCall}
        onMoveToCall={actions.moveToCall}
        onToast={say}
      />
    );
  }
  return (
    <BriefView
      project={project}
      derived={derived}
      onRenameProject={(title) => actions.updateDetails({ title })}
      onUpdateMeta={actions.updateDetails}
      onUpdateBriefSummary={(briefSummary) => actions.updateDetails({ briefSummary })}
      onAddBriefSection={actions.addSection}
      onUpdateBriefSection={actions.updateSection}
      onDeleteBriefSection={(id) => say("Section deleted", actions.deleteSection(id))}
      onEditBriefLine={actions.editLine}
      onFormatBriefLine={actions.formatLine}
      onReopen={(decision) => actions.setStatus(decision, "unclear")}
      onToggleChecklist={actions.tick}
      onAddChecklistItem={actions.addTask}
      onExportJson={() => {
        saveFile(project);
        say("Project saved as a file");
      }}
      onPaperStyle={(paperStyle) => actions.updateDetails({ paperStyle })}
      onOpenAsk={() => onGo("ask")}
      onToast={say}
    />
  );
}
