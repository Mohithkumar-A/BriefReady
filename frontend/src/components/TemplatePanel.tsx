"use client";

import { ImagePlus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { keepLogo, logoFrom } from "@/lib/logo";
import { ACCENTS, BACKGROUNDS, TEMPLATES } from "@/lib/paper";
import { DerivedProject, PaperStyle, Project } from "@/lib/schema";
import { PaperThumb } from "./BriefPaper";
import { Spinner } from "./ui";

const PARTS: Array<{ key: "quotes" | "checklist" | "signatures" | "wording"; label: string }> = [
  { key: "quotes", label: "Where each answer came from" },
  { key: "checklist", label: "Checklist" },
  { key: "signatures", label: "Place to sign" },
  { key: "wording", label: "The whole message, when printed" },
];

/** Changes how the brief beside it looks, on screen and on paper. */
export function TemplatePanel({
  project,
  derived,
  style,
  logo,
  onStyle,
  onLogo,
  onClose,
}: {
  project: Project;
  derived: DerivedProject;
  style: PaperStyle;
  logo: string | null;
  onStyle: (style: PaperStyle) => void;
  onLogo: (logo: string | null) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const change = (patch: Partial<PaperStyle>) => onStyle({ ...style, ...patch });

  async function pickLogo(file: File) {
    setBusy(true);
    setNote(null);
    const next = await logoFrom(file);
    setBusy(false);
    if (!next) {
      setNote("Use a PNG, JPG or WebP picture under 10 MB.");
      return;
    }
    onLogo(next);
    if (!keepLogo(next)) setNote("Your browser cannot keep the logo. It is used until you close this page.");
  }

  return (
    <aside
      id="templates"
      aria-label="Templates"
      className="look-panel-box br-no-print"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="look-title" className="text-lead font-semibold tracking-[-0.01em]">
          Templates
        </h2>
        <button type="button" onClick={onClose} aria-label="Close templates" className="-mr-2.5 grid h-11 w-11 place-items-center text-dim hover:text-text">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div role="radiogroup" aria-labelledby="look-title" className="look-grid">
        {TEMPLATES.map((t) => (
          <label key={t.id} className="look-option" title={t.hint}>
            <input type="radio" name="template" value={t.id} checked={style.template === t.id} onChange={() => change({ template: t.id })} className="sr-only" />
            <span className="look-thumb">
              <PaperThumb project={project} derived={derived} style={{ ...style, template: t.id }} logo={logo} />
            </span>
            <span className="block text-[13px] font-medium">{t.name}</span>
          </label>
        ))}
      </div>

      <section aria-labelledby="look-colour">
        <h3 id="look-colour" className="look-label">
          Colour
        </h3>
        <div role="radiogroup" aria-labelledby="look-colour" className="-ml-2 flex flex-wrap">
          {ACCENTS.map((a) => (
            <label key={a.id} title={a.name} className="look-dot">
              <input type="radio" name="accent" value={a.id} checked={style.accent === a.id} onChange={() => change({ accent: a.id })} aria-label={a.name} className="sr-only" />
              <span style={{ background: `linear-gradient(135deg, ${a.deep} 50%, ${a.light} 50%)` }} />
            </label>
          ))}
        </div>
      </section>

      <section aria-labelledby="look-background">
        <h3 id="look-background" className="look-label">
          Background
        </h3>
        <div role="radiogroup" aria-labelledby="look-background" className="flex flex-wrap gap-2">
          {BACKGROUNDS.map((b) => (
            <label key={b.id} className="look-chip">
              <input type="radio" name="background" value={b.id} checked={style.background === b.id} onChange={() => change({ background: b.id })} className="sr-only" />
              {b.name}
            </label>
          ))}
        </div>
      </section>

      <section aria-labelledby="look-logo">
        <h3 id="look-logo" className="look-label">
          Your logo
        </h3>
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
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="look-chip gap-2">
            {busy ? <Spinner /> : <ImagePlus size={16} aria-hidden="true" />}
            {logo ? "Change" : "Add"}
          </button>
          {logo && (
            <button
              type="button"
              onClick={() => {
                onLogo(null);
                keepLogo(null);
              }}
              className="look-chip gap-2"
            >
              <Trash2 size={15} aria-hidden="true" />
              Remove
            </button>
          )}
        </div>
        {note && (
          <p role="status" className="mt-2 text-sm text-soft">
            {note}
          </p>
        )}
      </section>

      <fieldset>
        <legend className="look-label">Show</legend>
        {PARTS.map(({ key, label }) => (
          <label key={key} className="flex min-h-10 cursor-pointer items-center gap-3 text-sm max-sm:min-h-11">
            <input type="checkbox" checked={style[key]} onChange={(e) => change({ [key]: e.target.checked })} className="h-5 w-5 shrink-0 accent-[var(--accent)]" />
            {label}
          </label>
        ))}
      </fieldset>
    </aside>
  );
}
