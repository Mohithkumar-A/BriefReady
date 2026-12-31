"use client";

import { Check, CircleDashed, CircleHelp, CircleMinus, Copy, GitFork } from "lucide-react";
import { ReactNode, useEffect, useRef, useState } from "react";
import { DecisionView, EffectiveStatus } from "@/lib/schema";

export type StatusKind = EffectiveStatus | "conflict";

export function statusOf(d: DecisionView): StatusKind {
  return d.conflict && !d.conflict.resolved ? "conflict" : d.status;
}

export const STATUS_WORD: Record<StatusKind, string> = {
  confirmed: "Confirmed",
  unclear: "Unclear",
  missing: "Missing",
  conflict: "Two answers",
  ruled_out: "Not included",
};

const STATUS_COLOR: Record<StatusKind, string> = {
  confirmed: "text-ok",
  unclear: "text-ask",
  missing: "text-soft",
  conflict: "text-clash",
  ruled_out: "text-out",
};

const STATUS_ICON: Record<StatusKind, typeof Check> = {
  confirmed: Check,
  unclear: CircleHelp,
  missing: CircleDashed,
  conflict: GitFork,
  ruled_out: CircleMinus,
};

/** Always an icon and a word, so the meaning never rests on colour. */
export function Status({ kind }: { kind: StatusKind }) {
  const Icon = STATUS_ICON[kind];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-note font-medium whitespace-nowrap ${STATUS_COLOR[kind]}`}
    >
      <Icon className="h-[1.1em] w-[1.1em] shrink-0" strokeWidth={2.25} aria-hidden="true" />
      {STATUS_WORD[kind]}
    </span>
  );
}

/** A turning ring, always beside words that say what is happening. */
export const Spinner = () => <span className="spin" aria-hidden="true" />;

/** Grey lines in the place of text that is on its way. */
export function WaitLines({ widths, className = "h-4" }: { widths: string[]; className?: string }) {
  return (
    <div aria-hidden="true" className="space-y-3">
      {widths.map((width, i) => (
        <div key={i} className={`wait-line ${className}`} style={{ width, animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

/** Moves keyboard and screen-reader focus to a heading when a step opens. */
export function StepHeading({
  children,
  className = "",
  focusOnOpen = true,
}: {
  children: ReactNode;
  className?: string;
  focusOnOpen?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (focusOnOpen) ref.current?.focus({ preventScroll: true });
  }, [focusOnOpen]);
  return (
    <h1 ref={ref} tabIndex={-1} className={`text-title font-semibold ${className}`}>
      {children}
    </h1>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  }
}

export function CopyButton({
  getText,
  label,
  className = "btn btn-main",
  onCopied,
}: {
  getText: () => string;
  label: string;
  className?: string;
  onCopied?: () => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), 2200);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        const done = await copyText(getText());
        setState(done ? "copied" : "failed");
        if (done) onCopied?.();
      }}
    >
      {state === "copied" ? <Check size={19} aria-hidden="true" /> : <Copy size={19} aria-hidden="true" />}
      <span aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Copying was blocked" : label}
      </span>
    </button>
  );
}

/** One-tap answers that fill the field; people can still change the words. */
export function QuickAnswers({
  options,
  onPick,
}: {
  options: string[];
  onPick: (text: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick answers">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onPick(o)} className="chip">
          {o}
        </button>
      ))}
    </div>
  );
}
