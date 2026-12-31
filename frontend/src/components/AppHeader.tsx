"use client";

import { Check, ChevronDown, CircleHelp, Download, Folder, FolderOpen, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Project } from "@/lib/schema";
import { BrandMark } from "./BrandMark";
import { showWalkthrough } from "./Walkthrough";

export type Step = "start" | "check" | "ask" | "brief";

const STEPS: Array<{ key: Step; label: string }> = [
  { key: "start", label: "Paste" },
  { key: "check", label: "Check" },
  { key: "ask", label: "Ask" },
  { key: "brief", label: "Brief" },
];

export function AppHeader({
  step,
  project,
  projects,
  onGo,
  onNew,
  onOpenProject,
  onOpenFile,
  onSaveFile,
  onDelete,
}: {
  step: Step;
  project: Project | null;
  projects: Project[];
  onGo: (step: Step) => void;
  onNew: () => void;
  onOpenProject: (id: string) => void;
  onOpenFile: () => void;
  onSaveFile: () => void;
  onDelete: (id: string) => void;
}) {
  const at = STEPS.findIndex((s) => s.key === step);
  return (
    <header className="br-no-print sticky top-0 z-40 border-b border-line bg-[var(--bg-rail)]">
      <div className="mx-auto flex h-[51px] max-w-[1400px] items-stretch gap-[min(0.5rem,2vw)] px-3 sm:gap-[min(1.5rem,2.5vw)] sm:px-6">
        <button
          type="button"
          onClick={() => onGo("start")}
          aria-label="BriefReady, start page"
          className="inline-flex shrink-0 items-center gap-2 px-1 text-[length:min(1.0625rem,2.7vw)] font-semibold tracking-[-0.02em]"
        >
          <BrandMark className="h-6 w-6" />
          <span className="hidden sm:inline">BriefReady</span>
        </button>

        <nav aria-label="Steps" data-tour="steps" className="shrink-0">
          <ol className="relative grid h-full grid-cols-4">
            {STEPS.map((s) => {
              const open = s.key === "start" || project !== null;
              const current = s.key === step;
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    disabled={!open}
                    aria-current={current ? "step" : undefined}
                    onClick={() => onGo(s.key)}
                    className={`h-full w-full px-[min(0.5rem,1.8vw)] text-[length:min(0.9375rem,4vw)] font-medium whitespace-nowrap transition-colors sm:px-[min(1.25rem,2.4vw)] sm:text-[length:min(0.9375rem,2.4vw)] ${
                      current
                        ? "text-text"
                        : open
                          ? "text-dim hover:text-text"
                          : "cursor-not-allowed text-[#777980]"
                    }`}
                  >
                    {s.label}
                  </button>
                </li>
              );
            })}
            <li
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-[3px] w-1/4 bg-accent transition-transform duration-300 ease-[var(--ease-in-out)]"
              style={{ transform: `translateX(${at * 100}%)` }}
            />
          </ol>
        </nav>

        <button
          type="button"
          onClick={showWalkthrough}
          aria-label="Show me around this screen"
          title="Show me around this screen"
          className="-mr-1 ml-auto inline-flex w-[min(2.75rem,10vw)] shrink-0 items-center justify-center text-dim transition-colors hover:text-text"
        >
          <CircleHelp size={20} aria-hidden="true" />
        </button>

        {projects.length > 0 && (
          <ProjectMenu
            project={project}
            projects={projects}
            onNew={onNew}
            onOpenProject={onOpenProject}
            onOpenFile={onOpenFile}
            onSaveFile={onSaveFile}
            onDelete={onDelete}
          />
        )}
      </div>
    </header>
  );
}

function ProjectMenu({
  project,
  projects,
  onNew,
  onOpenProject,
  onOpenFile,
  onSaveFile,
  onDelete,
}: {
  project: Project | null;
  projects: Project[];
  onNew: () => void;
  onOpenProject: (id: string) => void;
  onOpenFile: () => void;
  onSaveFile: () => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const act = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const row =
    "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-raised-hover";

  return (
    <div ref={rootRef} className="relative flex min-w-0 items-center">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="project-menu"
        onClick={() => setOpen((o) => !o)}
        aria-label={project ? `Projects. Open now: ${project.title}` : "Projects"}
        className="btn btn-quiet max-w-full min-h-11 min-w-0 text-note max-sm:gap-1 max-sm:px-[min(0.625rem,2vw)]"
      >
        <Folder size={19} aria-hidden="true" className="sm:hidden" />
        <span className="hidden max-w-[16rem] min-w-0 truncate sm:block">
          {project?.title ?? "Your projects"}
        </span>
        <ChevronDown size={17} className="shrink-0" aria-hidden="true" />
      </button>
      {open && (
        <div
          id="project-menu"
          className="unfold absolute top-full right-0 z-50 mt-1.5 w-[min(21rem,calc(100vw-2rem))] rounded-xl border border-[var(--border-strong)] bg-raised p-2 shadow-xl"
        >
          <button type="button" className={`${row} font-semibold`} onClick={act(onNew)}>
            <Plus size={19} aria-hidden="true" />
            New message
          </button>
          <p className="mt-2 px-3 text-note text-dim">Your projects</p>
          <ul className="max-h-64 overflow-y-auto">
            {projects.map((p) => (
              <li key={p.id} className="flex items-center">
                <button type="button" className={`${row} min-w-0 flex-1`} onClick={act(() => onOpenProject(p.id))}>
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  {p.id === project?.id && (
                    <Check size={18} className="shrink-0 text-ok" aria-label="Open now" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${p.title}`}
                  onClick={() => onDelete(p.id)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-dim hover:bg-raised-hover hover:text-clash"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 border-t border-line pt-2">
            {project && (
              <button type="button" className={row} onClick={act(onSaveFile)}>
                <Download size={19} aria-hidden="true" />
                Save this project as a file
              </button>
            )}
            <button type="button" className={row} onClick={act(onOpenFile)}>
              <FolderOpen size={19} aria-hidden="true" />
              Open a saved project file
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
