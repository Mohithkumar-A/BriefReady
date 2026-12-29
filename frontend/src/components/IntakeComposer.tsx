"use client";

import {
  AlertTriangle,
  ArrowRight,
  FileUp,
  Mail,
  MessageSquareText,
  ShieldAlert,
} from "lucide-react";
import React, { useMemo, useRef, useState } from "react";
import { SAMPLE_REQUESTS, SampleRequest } from "@/lib/samples";
import { detectSensitiveData } from "@/lib/rules";

export function IntakeComposer({
  onAnalyze,
  onLoadSample,
  onImportFile,
  isAnalyzing,
  corruptedRaw,
  onDownloadCorrupted,
  onDismissCorrupted,
}: {
  onAnalyze: (
    text: string,
    options: { title: string; isDesignWork: boolean; manualMode: boolean }
  ) => void;
  onLoadSample: (sample: SampleRequest) => void;
  onImportFile: (file: File) => void;
  isAnalyzing: boolean;
  corruptedRaw: string | null;
  onDownloadCorrupted: () => void;
  onDismissCorrupted: () => void;
}) {
  const [text, setText] = useState("");
  const [isDesignWork, setIsDesignWork] = useState(true);
  const [manualMode, setManualMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const MAX_LEN = 8000;
  const warnings = useMemo(() => detectSensitiveData(text), [text]);

  function deriveTitle(raw: string): string {
    const first = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    if (!first) return "Untitled request";
    return first.length > 52 ? `${first.slice(0, 49).trimEnd()}…` : first;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) {
      setError("Paste a message or pick a sample below.");
      return;
    }
    if (cleaned.length > MAX_LEN) {
      setError(`Keep requests under ${MAX_LEN.toLocaleString()} characters.`);
      return;
    }
    setError(null);
    onAnalyze(cleaned, {
      title: deriveTitle(cleaned),
      isDesignWork,
      manualMode,
    });
  }

  return (
    <div className="br-view-enter mx-auto w-full max-w-[760px] px-5 pt-12 pb-16 sm:pt-16">
      {corruptedRaw && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-4 py-3 text-sm"
          style={{
            backgroundColor: "var(--danger-bg)",
            borderColor: "var(--danger-border)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className="h-4 w-4 shrink-0"
              style={{ color: "var(--danger)" }}
              strokeWidth={1.75}
            />
            <span className="text-[13px] text-[var(--text)]">
              Saved data looked damaged. Download a backup before dismissing.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownloadCorrupted}
              className="br-press br-btn-subtle rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
            >
              Download
            </button>
            <button
              type="button"
              onClick={onDismissCorrupted}
              className="br-press br-btn-ghost rounded-[7px] px-2 py-1 text-xs text-[var(--text-sec)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <h1 className="text-balance text-[2rem] font-semibold tracking-[-0.03em] leading-[1.12] text-[var(--text)] sm:text-[2.35rem]">
        Paste a client request.
      </h1>
      <p className="mt-2.5 text-[15px] text-[var(--text-sec)]">
        Confirmed points keep exact quotes. Open details become client questions.
      </p>

      <form onSubmit={handleSubmit} className="mt-7">
        <div
          className="rounded-[12px] border bg-[var(--bg-well)] transition-colors duration-150 focus-within:border-[var(--accent-ring)]"
          style={{
            borderColor: error ? "var(--danger-border)" : "var(--border-strong)",
          }}
        >
          <label htmlFor="briefready-request-input" className="sr-only">
            Client project request
          </label>
          <textarea
            id="briefready-request-input"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError(null);
            }}
            rows={6}
            maxLength={MAX_LEN + 100}
            placeholder="Example: Build a modern website quickly"
            className="min-h-[152px] w-full resize-none bg-transparent px-4 py-4 text-[15.5px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none sm:min-h-[176px]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-4 text-[13px] text-[var(--text-sec)]">
              <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={isDesignWork}
                  onChange={(e) => setIsDesignWork(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                <span>Design work</span>
              </label>

              <label
                className="inline-flex cursor-pointer items-center gap-2 select-none"
                title="Tag phrases by hand instead of running extraction"
              >
                <input
                  type="checkbox"
                  checked={manualMode}
                  onChange={(e) => setManualMode(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                <span>Manual</span>
              </label>

              <span className="font-mono text-[11px] tabular-nums text-[var(--text-dim)]">
                {text.length.toLocaleString()}/{MAX_LEN.toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportFile(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-2 text-[13px] text-[var(--text-sec)]"
              >
                <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                Import
              </button>

              <button
                type="submit"
                disabled={isAnalyzing}
                className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[#08080a] disabled:opacity-60"
              >
                {isAnalyzing ? "Checking…" : manualMode ? "Start manual" : "Check request"}
                {!isAnalyzing && <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-2.5 text-[13px]" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}

        {warnings.length > 0 && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-[8px] border px-3.5 py-2 text-[13px]"
            style={{
              backgroundColor: "var(--warn-bg)",
              borderColor: "var(--warn-border)",
              color: "var(--text-soft)",
            }}
          >
            <ShieldAlert className="h-4 w-4 shrink-0" style={{ color: "var(--warn)" }} strokeWidth={1.75} />
            <span>{warnings.join(" · ")} — remove before sharing.</span>
          </div>
        )}

        <p className="mt-3 text-xs text-[var(--text-dim)]">
          Stored in this browser. No sign-in required. Server mode uses paid-tier Gemini (no training).
        </p>
      </form>

      {/* Three concise sample triggers */}
      <section className="mt-11">
        <p className="text-[13px] font-medium text-[var(--text-sec)]">
          Or try a saved sample
        </p>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {SAMPLE_REQUESTS.map((sample) => {
            const Icon =
              sample.id === "sample_modern_web"
                ? MessageSquareText
                : sample.id === "sample_clinic_traps"
                  ? AlertTriangle
                  : Mail;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => onLoadSample(sample)}
                className="br-press br-row-hover flex flex-col items-start rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-left"
              >
                <div className="flex w-full items-center justify-between">
                  <Icon className="h-4 w-4 text-[var(--accent-light)]" strokeWidth={1.65} />
                  <span className="text-[11px] text-[var(--text-dim)]">
                    {sample.tag}
                  </span>
                </div>
                <span className="mt-2.5 text-[13.5px] font-medium leading-snug text-[var(--text)]">
                  {sample.title}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
