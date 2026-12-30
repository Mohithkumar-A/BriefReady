"use client";

import { Check, ChevronDown, Download, FolderOpen, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Project } from "@/lib/schema";
import { BrandMark } from "./BrandMark";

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
    <header className="br-no-print sticky top-0 z-40 border-b border-line bg-bg">
      <div className="mx-auto grid max-w-[1200px] grid-cols-[auto_1fr] items-center gap-x-4 px-4 py-2 sm:px-6 md:grid-cols-[1fr_auto_1fr]">
        <button
          type="button"
          onClick={() => onGo("start")}
          className="inline-flex min-h-11 items-center gap-2.5 justify-self-start font-display text-lead font-bold"
        >
          <BrandMark />
          BriefReady
        </button>

        <nav
          aria-label="Steps"
          className="order-last col-span-full -mx-1 md:order-none md:col-span-1 md:mx-0"
        >
          <ol className="grid grid-cols-4 gap-1 md:flex">
            {STEPS.map((s, i) => {
              const open = s.key === "start" || project !== null;
              const current = s.key === step;
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    disabled={!open}
                    aria-current={current ? "step" : undefined}
                    onClick={() => onGo(s.key)}
                    className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-1.5 text-note font-medium md:px-4 ${
                      current
                        ? "bg-raised text-text"
                        : open
                          ? "text-soft hover:bg-panel hover:text-text"
                          : "cursor-not-allowed text-dim"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.8125rem] font-bold ${
                        current
                          ? "bg-accent text-on-accent"
                          : i < at
                            ? "bg-ok-bg text-ok"
                            : "bg-panel text-dim"
                      }`}
                    >
                      {i < at ? <Check size={14} strokeWidth={3} /> : i + 1}
                    </span>
                    {s.label}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {projects.length > 0 ? (
          <ProjectMenu
            project={project}
            projects={projects}
            onNew={onNew}
            onOpenProject={onOpenProject}
            onOpenFile={onOpenFile}
            onSaveFile={onSaveFile}
            onDelete={onDelete}
          />
        ) : (
          <span />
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
    <div ref={rootRef} className="relative min-w-0 justify-self-end">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="project-menu"
        onClick={() => setOpen((o) => !o)}
        className="btn btn-quiet max-w-full"
      >
        <span className="max-w-[9rem] truncate sm:max-w-[13rem]">
          {project?.title ?? "My projects"}
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {open && (
        <div
          id="project-menu"
          className="enter absolute right-0 z-50 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-line-strong bg-raised p-2 shadow-xl"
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
