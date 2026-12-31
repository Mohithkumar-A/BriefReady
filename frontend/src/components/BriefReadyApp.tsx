"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { deriveProject } from "@/lib/derive";
import { buildProject } from "@/lib/project";
import { DerivedProject, Project, WorkspaceStoreSchema } from "@/lib/schema";
import { downloadTextFile, mergeImported } from "@/lib/storage";
import { workspace } from "@/lib/workspace";
import { linkApi, readText } from "@/lib/api";
import { clearTabData } from "@/lib/drafts";
import { AppHeader, Step } from "./AppHeader";
import { AskClientView } from "./AskClientView";
import { BriefView } from "./BriefView";
import { CheckScreen } from "./CheckScreen";
import { IntakeComposer } from "./IntakeComposer";
import { useClientAnswers } from "./useClientAnswers";
import { ProjectActions, useProjectActions } from "./useProjectActions";

const BASIC_READER = "Checked with the basic reader. Look for anything it missed.";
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
  const [reading, setReading] = useState(false);
  /** Goes up when another project is opened, so a late reading does not interrupt it. */
  const turn = useRef(0);

  const project = store.projects.find((p) => p.id === store.activeProjectId) ?? null;
  const derived = useMemo(() => (project ? deriveProject(project) : null), [project]);
  const step: Step = project ? wanted : "start";

  const say = useCallback((text: string, undo?: () => void) => {
    setToast({ text, undo });
    setToastOpen(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastOpen(false), undo ? 6000 : 2600);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Moving on by hand also puts away the last notice. */
  const go = useCallback((to: Step) => {
    turn.current++;
    setToastOpen(false);
    goTo(to);
  }, []);

  async function openFile(file: File) {
    turn.current++;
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

  async function startReading(text: string, isDesignWork: boolean) {
    const mine = ++turn.current;
    setReading(true);
    const result = await readText(text);
    setReading(false);
    if (mine !== turn.current) return;
    addProject(buildProject(text, { isDesignWork, reading: result }));
    if (reader && result.source === "basic") say(BASIC_READER);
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
          turn.current++;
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
            isAnalyzing={reading}
            reader={reader}
            corruptedRaw={damagedRaw}
            onAnalyze={(text, options) => void startReading(text, options.isDesignWork)}
            onLoadSample={(sample) => {
              turn.current++;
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
            aiOn={reader !== null}
            onGo={go}
          />
        )}
      </main>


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
  aiOn,
  onGo,
}: {
  step: Step;
  project: Project;
  derived: DerivedProject;
  say: (text: string, undo?: () => void) => void;
  aiOn: boolean;
  onGo: (step: Step) => void;
}) {
  const actions = useProjectActions(project.id);
  useClientAnswers(project, step === "ask", say);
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
  onGo,
}: {
  step: Step;
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  say: (text: string, undo?: () => void) => void;
  aiOn: boolean;
  onGo: (step: Step) => void;
}) {
  if (step === "check") {
    return (
      <CheckScreen
        project={project}
        derived={derived}
        actions={actions}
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
      onToggleChecklist={actions.tick}
      onAddChecklistItem={actions.addTask}
      onExportJson={() => {
        saveFile(project);
        say("Project saved as a file");
      }}
      onOpenAsk={() => onGo("ask")}
      onToast={say}
    />
  );
}
