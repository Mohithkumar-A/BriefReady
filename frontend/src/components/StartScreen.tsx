"use client";

import { ArrowRight, FileText, FolderOpen, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { detectSensitiveData } from "@/lib/rules";
import { SampleRequest } from "@/lib/samples";
import { Project } from "@/lib/schema";
import { LiveExample } from "./LiveExample";

const MAX_LENGTH = 8000;

export function StartScreen({
  recent,
  damaged,
  onStart,
  onOpenSample,
  onOpenProject,
  onOpenFile,
  onDownloadDamaged,
  onDismissDamaged,
}: {
  recent: Project[];
  damaged: boolean;
  onStart: (text: string, options: { isDesignWork: boolean; byHand: boolean }) => void;
  onOpenSample: (sample: SampleRequest) => void;
  onOpenProject: (id: string) => void;
  onOpenFile: () => void;
  onDownloadDamaged: () => void;
  onDismissDamaged: () => void;
}) {
  const [text, setText] = useState("");
  const [isDesignWork, setIsDesignWork] = useState(true);
  const [byHand, setByHand] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const warnings = useMemo(() => detectSensitiveData(text), [text]);
  const left = MAX_LENGTH - text.length;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) {
      setError("Paste your client's message first, or try an example.");
      boxRef.current?.focus();
      return;
    }
    if (cleaned.length > MAX_LENGTH) {
      setError(`This message is ${(cleaned.length - MAX_LENGTH).toLocaleString("en")} characters too long. Paste the most important part.`);
      boxRef.current?.focus();
      return;
    }
    onStart(cleaned, { isDesignWork, byHand });
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-8 pb-16 sm:px-6 sm:pt-14">
      {damaged && (
        <div role="alert" className="mb-8 rounded-2xl bg-clash-bg p-5">
          <p className="flex gap-3 font-medium">
            <TriangleAlert size={22} className="mt-0.5 shrink-0 text-clash" aria-hidden="true" />
            Some of your saved work could not be read. We kept a copy, so nothing is thrown away yet.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={onDownloadDamaged} className="btn btn-second">
              Download the copy
            </button>
            <button type="button" onClick={onDismissDamaged} className="btn btn-quiet">
              Delete the copy
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14">
        <div>
          <h1 className="font-display text-hero font-bold tracking-[-0.02em]">
            Turn a client&rsquo;s message into a clear brief
          </h1>
          <p className="mt-4 max-w-[46ch] text-lead text-soft">
            For freelancers. See what is confirmed, what is still missing, and what to ask before you
            quote.
          </p>

          <form onSubmit={submit} className="mt-7" noValidate>
            <label htmlFor="client-message" className="font-semibold">
              Paste what your client sent you
            </label>
            <textarea
              ref={boxRef}
              id="client-message"
              name="client-message"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              rows={6}
              aria-invalid={Boolean(error)}
              aria-describedby="message-help"
              placeholder="Hi, we need a website for our clinic…"
              className="field mt-2 min-h-44 resize-y bg-panel"
            />
            <div id="message-help" aria-live="polite">
              {error && <p className="mt-2 font-medium text-clash">{error}</p>}
              {!error && left < 1000 && (
                <p className="mt-2 text-note text-dim">
                  {left >= 0
                    ? `${left.toLocaleString("en")} characters left`
                    : `${(-left).toLocaleString("en")} characters too long`}
                </p>
              )}
              {warnings.length > 0 && (
                <p className="mt-3 flex gap-2.5 rounded-xl bg-ask-bg px-4 py-3 text-note">
                  <TriangleAlert size={19} className="mt-0.5 shrink-0 text-ask" aria-hidden="true" />
                  This looks like it contains {warnings.join(" and ")}. Please remove it before you
                  continue.
                </p>
              )}
            </div>

            <button type="submit" className="btn btn-main mt-4 w-full sm:w-auto">
              {byHand ? "Start marking" : "Check this message"}
              <ArrowRight size={20} aria-hidden="true" />
            </button>
            <p className="mt-3 text-note text-dim">
              No sign-up. The message stays in this browser.
            </p>

            <details className="group mt-3">
              <summary className="btn btn-quiet -ml-3 list-none [&::-webkit-details-marker]:hidden">
                <SlidersHorizontal size={18} aria-hidden="true" />
                More options
              </summary>
              <div className="mt-2 space-y-1 rounded-2xl bg-panel p-4">
                <label className="flex min-h-11 items-start gap-3 py-1.5">
                  <input
                    type="checkbox"
                    name="design-work"
                    checked={isDesignWork}
                    onChange={(e) => setIsDesignWork(e.target.checked)}
                    className="check mt-0.5"
                  />
                  <span>
                    This job includes design
                    <span className="block text-note text-dim">
                      Makes the look and feel a must-have answer.
                    </span>
                  </span>
                </label>
                <label className="flex min-h-11 items-start gap-3 py-1.5">
                  <input
                    type="checkbox"
                    name="by-hand"
                    checked={byHand}
                    onChange={(e) => setByHand(e.target.checked)}
                    className="check mt-0.5"
                  />
                  <span>
                    I will mark the message myself
                    <span className="block text-note text-dim">
                      Nothing is read automatically. You select the words.
                    </span>
                  </span>
                </label>
                <button type="button" onClick={onOpenFile} className="btn btn-second mt-2">
                  <FolderOpen size={18} aria-hidden="true" />
                  Open a saved project file
                </button>
              </div>
            </details>
          </form>

          {recent.length > 0 && (
            <section className="mt-8" aria-labelledby="recent-title">
              <h2 id="recent-title" className="font-semibold">
                Carry on where you stopped
              </h2>
              <ul className="mt-2 divide-y divide-line border-y border-line">
                {recent.slice(0, 3).map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onOpenProject(p.id)}
                      className="flex min-h-12 w-full items-center gap-3 py-2.5 text-left hover:text-accent"
                    >
                      <FileText size={19} className="shrink-0 text-dim" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{p.title}</span>
                      <ArrowRight size={18} className="shrink-0 text-dim" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <LiveExample onOpen={onOpenSample} />
      </div>
    </div>
  );
}
