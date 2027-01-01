"use client";

import { useEffect } from "react";
import { createPortal, flushSync } from "react-dom";
import { DerivedProject, PaperStyle, Project } from "@/lib/schema";
import "@/app/paper.css";
import { BriefPaper } from "./BriefPaper";

/**
 * The pages that come out of the printer or into the PDF. They are always
 * ready while the brief is open, so printing from the browser's own menu gives
 * the same result as the button.
 */
export function PrintedBrief({ project, derived, style, logo }: { project: Project; derived: DerivedProject; style: PaperStyle; logo: string | null }) {
  useEffect(() => {
    let title = "";
    const before = () => {
      // What is still being typed is saved first, and shown on the pages.
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.matches("textarea, input, [contenteditable]")) flushSync(() => field.blur());
      // Browsers name the file after the page.
      title = document.title;
      document.title = `${project.title} brief`;
    };
    const after = () => {
      if (title) document.title = title;
    };
    document.documentElement.classList.add("has-paper");
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      document.documentElement.classList.remove("has-paper");
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [project.title]);

  return createPortal(
    <div aria-hidden="true" className="paper-print">
      <style>{"@media print { @page { size: A4; margin: 0; } }"}</style>
      <BriefPaper project={project} derived={derived} style={style} logo={logo} />
    </div>,
    document.body
  );
}
