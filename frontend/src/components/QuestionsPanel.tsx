"use client";

import { Check, Copy, Link2 } from "lucide-react";
import React, { useState } from "react";
import { formatQuestionsForClient } from "@/lib/format";
import { DerivedProject } from "@/lib/schema";

export function QuestionsPanel({
  derived,
  onCopySuccess,
  onOpenClientLink,
}: {
  derived: DerivedProject;
  onCopySuccess: (msg: string) => void;
  onOpenClientLink?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const message = formatQuestionsForClient(derived);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = message;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    onCopySuccess("Questions copied — ready to paste");
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-medium text-[var(--text)]">
            Questions to ask the client
          </h3>
          <p className="text-xs text-[var(--text-dim)]">
            {derived.topQuestions.length > 0
              ? `Top ${derived.topQuestions.length} open ${derived.topQuestions.length === 1 ? "decision" : "decisions"} — maximum five at a time.`
              : "No open questions remain."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenClientLink && derived.topQuestions.length > 0 && (
            <button
              type="button"
              onClick={onOpenClientLink}
              className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-soft)]"
            >
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              Send as link
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" strokeWidth={2} />
                Copy questions
              </>
            )}
          </button>
        </div>
      </div>

      <pre className="mt-3 whitespace-pre-wrap rounded-[8px] border border-[var(--border)] bg-[var(--bg-well)] p-3.5 font-sans text-[13.5px] leading-relaxed text-[var(--text-soft)]">
        {message}
      </pre>
    </section>
  );
}
