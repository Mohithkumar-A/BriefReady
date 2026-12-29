"use client";

import {
  AlertTriangle,
  ArrowRight,
  FileUp,
  Info,
  Mail,
  MessageSquareText,
  ShieldAlert,
  Wrench,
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
      setError("Paste a client message first, or pick one of the samples below.");
      return;
    }
    if (cleaned.length > MAX_LEN) {
      setError(`Keep pasted requests under ${MAX_LEN.toLocaleString()} characters.`);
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
    <div className="br-view-enter mx-auto w-full max-w-[820px] px-5 pt-10 pb-16 sm:pt-14">
      {corruptedRaw && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-4 py-3 text-sm"
          style={{
            backgroundColor: "var(--danger-bg)",
            borderColor: "var(--danger-border)",
            color: "var(--text)",
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              style={{ color: "var(--danger)" }}
              strokeWidth={1.75}
            />
            <div>
              <p className="font-medium">Saved browser data looked damaged.</p>
              <p className="text-[13px] text-[var(--text-sec)]">
                A fresh workspace opened. Download the old copy before dismissing so nothing is lost.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownloadCorrupted}
              className="br-press br-btn-subtle rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
            >
              Download copy
            </button>
            <button
              type="button"
              onClick={onDismissCorrupted}
              className="br-press br-btn-ghost rounded-[8px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Straight into the task: one crisp heading + one short sentence */}
      <div className="max-w-[66ch]">
        <h1 className="text-balance text-[2rem] font-semibold tracking-[-0.03em] leading-[1.12] text-[var(--text)] sm:text-[2.25rem]">
          Paste a client request.
        </h1>
        <p className="mt-2.5 text-pretty text-[15px] leading-relaxed text-[var(--text-sec)]">
          Every confirmed item keeps the client&apos;s exact words beside it.
          Anything vague, conflicting, or missing becomes a question to ask
          before you quote.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-7">
        <div
          className="rounded-[12px] border bg-[var(--bg-well)] transition-colors duration-150 focus-within:border-[var(--accent-ring)]"
          style={{ borderColor: error ? "var(--danger-border)" : "var(--border-strong)" }}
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
            rows={7}
            maxLength={MAX_LEN + 100}
            placeholder={"Paste a WhatsApp message, email thread, or note…\nExample: Build a modern website quickly"}
            className="w-full resize-y bg-transparent px-4 py-3.5 text-[15px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none"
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
                title="Skip automatic extraction and tag phrases yourself"
              >
                <input
                  type="checkbox"
                  checked={manualMode}
                  onChange={(e) => setManualMode(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                <span className="inline-flex items-center gap-1">
                  <Wrench className="h-3 w-3" strokeWidth={1.75} />
                  Manual mode
                </span>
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
                className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13px] font-medium text-[var(--text-sec)]"
              >
                <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                Import file
              </button>

              <button
                type="submit"
                disabled={isAnalyzing}
                className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[#08080a] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isAnalyzing ? (
                  <>Analyzing…</>
                ) : (
                  <>
                    {manualMode ? "Open manual review" : "Analyse request"}
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-2.5 text-[13px]"
            style={{ color: "var(--danger)" }}
          >
            {error}
          </p>
        )}

        {warnings.length > 0 && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-[8px] border px-3.5 py-2.5 text-[13px]"
            style={{
              backgroundColor: "var(--warn-bg)",
              borderColor: "var(--warn-border)",
              color: "var(--text)",
            }}
          >
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0"
              style={{ color: "var(--warn)" }}
              strokeWidth={1.75}
            />
            <div>
              <span className="font-medium">Sensitive detail spotted: </span>
              <span className="text-[var(--text-soft)]">
                {warnings.join(" · ")}. Remove passwords, API keys, OTPs, or card numbers before sharing or sending to any AI service.
              </span>
            </div>
          </div>
        )}

        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-[var(--text-dim)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>
            This workspace runs rule checks locally in your browser and stores projects only on this device. When connected to a server, requests go to a paid-tier Gemini API (never used to train models). No sign-in required.
          </span>
        </p>
      </form>

      {/* Three saved sample requests */}
      <section className="mt-10 border-t border-[var(--border)] pt-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-medium text-[var(--text)]">
            Try a sample request
          </h2>
          <span className="text-xs text-[var(--text-dim)]">
            Saved locally — also works offline
          </span>
        </div>

        <div className="mt-3.5 grid gap-3 sm:grid-cols-3">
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
                className="br-press br-row-hover group flex flex-col items-start rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4 text-left"
              >
                <Icon
                  className="h-4 w-4 text-[var(--accent-light)]"
                  strokeWidth={1.65}
                />
                <span className="mt-3 text-[14px] font-medium leading-snug text-[var(--text)]">
                  {sample.title}
                </span>
                <span className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-sec)]">
                  {sample.description}
                </span>
                <span className="mt-auto flex w-full items-center justify-between pt-3 text-xs text-[var(--text-dim)] group-hover:text-[var(--text)]">
                  <span>{sample.tag}</span>
                  <span className="font-medium">Open</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
