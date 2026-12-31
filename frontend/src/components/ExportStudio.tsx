"use client";

import { ArrowLeft, CircleHelp, ImagePlus, Printer, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { keepLogo, logoFrom, readLogo } from "@/lib/logo";
import { ACCENTS, BACKGROUNDS, DEFAULT_STYLE, TEMPLATES } from "@/lib/paper";
import { DerivedProject, PaperStyle, Project } from "@/lib/schema";
import "@/app/paper.css";
import { BriefPaper, PaperThumb } from "./BriefPaper";
import { Spinner } from "./ui";
import { showWalkthrough, Walkthrough } from "./Walkthrough";

const PARTS: Array<{ key: "quotes" | "checklist" | "signatures" | "wording"; label: string }> = [
  { key: "quotes", label: "The client's own words" },
  { key: "checklist", label: "Checklist" },
  { key: "signatures", label: "Place to sign" },
  { key: "wording", label: "The whole message, at the end" },
];

/** A4 in CSS pixels. */
const PAGE_WIDTH = 794;

/** The step after the brief: pick how it looks, see the real pages, save them. */
export function ExportStudio({
  project,
  derived,
  onStyle,
  onClose,
}: {
  project: Project;
  derived: DerivedProject;
  onStyle: (style: PaperStyle) => void;
  onClose: () => void;
}) {
  const style = project.paperStyle ?? DEFAULT_STYLE;
  const [logo, setLogo] = useState<string | null>(readLogo);
  const [logoNote, setLogoNote] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [zoom, setZoom] = useState(0.6);
  const rootRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const change = (patch: Partial<PaperStyle>) => onStyle({ ...style, ...patch });

  // The app behind stays still and out of reach, and only the pages are printed.
  useEffect(() => {
    const root = rootRef.current!;
    const from = document.activeElement as HTMLElement | null;
    const others = Array.from(document.body.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== root && !el.inert && !/^(?:SCRIPT|STYLE)$/.test(el.tagName)
    );
    others.forEach((el) => (el.inert = true));
    document.documentElement.classList.add("exporting");
    root.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    return () => {
      others.forEach((el) => (el.inert = false));
      document.documentElement.classList.remove("exporting");
      from?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const desk = deskRef.current!;
    const fit = () => setZoom(Math.min(1, (desk.clientWidth - (desk.clientWidth < 640 ? 24 : 72)) / PAGE_WIDTH));
    const watch = new ResizeObserver(fit);
    watch.observe(desk);
    return () => watch.disconnect();
  }, []);

  const save = useCallback(() => {
    // Browsers name the file after the page.
    const before = document.title;
    document.title = `${project.title} brief`;
    const back = () => {
      document.title = before;
      window.removeEventListener("afterprint", back);
    };
    window.addEventListener("afterprint", back);
    window.print();
  }, [project.title]);

  async function pickLogo(file: File) {
    setLogoBusy(true);
    setLogoNote(null);
    const next = await logoFrom(file);
    setLogoBusy(false);
    if (!next) {
      setLogoNote("Use a PNG, JPG or WebP picture under 10 MB.");
      return;
    }
    setLogo(next);
    if (!keepLogo(next)) setLogoNote("Your browser cannot keep the logo. It is used until you close this page.");
  }

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-title"
      className="export-root"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !document.querySelector("dialog[open]")) onClose();
      }}
    >
      <style>{"@media print { @page { size: A4; margin: 0; } }"}</style>
      <header className="export-bar export-ui">
        <button type="button" onClick={onClose} className="btn btn-quiet min-h-11 gap-2 px-2 text-sm">
          <ArrowLeft size={18} aria-hidden="true" />
          <span className="max-sm:sr-only">Back to the brief</span>
        </button>
        <h1 id="export-title" tabIndex={-1} className="min-w-0 truncate text-lead font-semibold tracking-[-0.01em] outline-none">
          Save as PDF
        </h1>
        <button
          type="button"
          onClick={showWalkthrough}
          aria-label="Show me around this screen"
          title="Show me around this screen"
          className="ml-auto grid h-11 w-11 shrink-0 place-items-center text-dim hover:text-text"
        >
          <CircleHelp size={20} aria-hidden="true" />
        </button>
        <button type="button" onClick={save} data-tour="save-pdf" className="btn btn-main min-h-11 shrink-0 gap-2 px-4 text-sm sm:px-5">
          <Printer size={17} aria-hidden="true" />
          Save as PDF
        </button>
      </header>

      <div className="export-side export-ui">
        <section aria-labelledby="export-look">
          <h2 id="export-look" className="export-label">
            Look
          </h2>
          <div role="radiogroup" aria-labelledby="export-look" data-tour="templates" className="export-looks">
            {TEMPLATES.map((t) => (
              <label key={t.id} className="export-look">
                <input type="radio" name="template" value={t.id} checked={style.template === t.id} onChange={() => change({ template: t.id })} className="sr-only" />
                <span className="export-thumb">
                  <PaperThumb project={project} derived={derived} style={{ ...style, template: t.id }} logo={logo} />
                </span>
                <span className="block text-sm font-medium">{t.name}</span>
                <span className="block text-xs text-dim max-lg:hidden">{t.hint}</span>
              </label>
            ))}
          </div>
        </section>

        <div data-tour="paper-colours" className="export-pair">
          <section aria-labelledby="export-colour">
            <h2 id="export-colour" className="export-label">
              Colour
            </h2>
            <div role="radiogroup" aria-labelledby="export-colour" className="flex flex-wrap gap-1">
              {ACCENTS.map((a) => (
                <label key={a.id} title={a.name} className="export-dot">
                  <input type="radio" name="accent" value={a.id} checked={style.accent === a.id} onChange={() => change({ accent: a.id })} aria-label={a.name} className="sr-only" />
                  <span style={{ background: `linear-gradient(135deg, ${a.deep} 50%, ${a.light} 50%)` }} />
                </label>
              ))}
            </div>
          </section>
          <section aria-labelledby="export-background">
            <h2 id="export-background" className="export-label">
              Background
            </h2>
            <div role="radiogroup" aria-labelledby="export-background" className="flex flex-wrap gap-2">
              {BACKGROUNDS.map((b) => (
                <label key={b.id} className="export-chip">
                  <input type="radio" name="background" value={b.id} checked={style.background === b.id} onChange={() => change({ background: b.id })} className="sr-only" />
                  {b.name}
                </label>
              ))}
            </div>
          </section>
          <section aria-labelledby="export-logo">
            <h2 id="export-logo" className="export-label">
              Your logo
            </h2>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Choose a logo"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void pickLogo(file);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} disabled={logoBusy} className="export-chip gap-2">
                {logoBusy ? <Spinner /> : <ImagePlus size={16} aria-hidden="true" />}
                {logo ? "Change" : "Add"}
              </button>
              {logo && (
                <button
                  type="button"
                  onClick={() => {
                    setLogo(null);
                    keepLogo(null);
                  }}
                  className="export-chip gap-2"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Remove
                </button>
              )}
            </div>
            {logoNote && (
              <p role="status" className="mt-2 text-sm text-soft">
                {logoNote}
              </p>
            )}
          </section>
        </div>

        <fieldset data-tour="paper-parts">
          <legend className="export-label">What goes in</legend>
          {PARTS.map(({ key, label }) => (
            <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" checked={style[key]} onChange={(e) => change({ [key]: e.target.checked })} className="h-5 w-5 shrink-0 accent-[var(--accent)]" />
              {label}
            </label>
          ))}
        </fieldset>
      </div>

      <div ref={deskRef} className="export-desk" tabIndex={0} role="region" aria-label="The pages">
        <div className="export-pages" style={{ zoom }}>
          <BriefPaper project={project} derived={derived} style={style} logo={logo} />
        </div>
      </div>
      <Walkthrough screen="export" />
    </div>,
    document.body
  );
}
