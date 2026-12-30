"use client";

import { ArrowRight, Printer } from "lucide-react";
import { DerivedProject, Project } from "@/lib/schema";

/** One page to keep beside the phone, on screen or printed. */
export function CallSheet({
  project,
  derived,
  onReply,
}: {
  project: Project;
  derived: DerivedProject;
  onReply: () => void;
}) {
  const confirmed = derived.decisions.filter((d) => d.status === "confirmed");
  return (
    <div className="max-w-[48rem]">
      <div className="br-no-print mb-5 flex flex-wrap gap-3">
        <button type="button" onClick={() => window.print()} className="btn btn-main">
          <Printer size={20} aria-hidden="true" />
          Print the call sheet
        </button>
        <button type="button" onClick={onReply} className="btn btn-second min-h-13">
          Add my notes afterwards
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>

      <article className="br-print-sheet rounded-lg bg-paper px-6 py-7 text-paper-ink sm:px-9">
        <h2 className="font-display text-title font-semibold">Call sheet: {project.title}</h2>
        <p className="mt-1 text-[#5c5c64]">{derived.readinessLabel}</p>

        <h3 className="mt-6 font-semibold">Ask on the call</h3>
        {derived.openQuestions.length === 0 ? (
          <p className="mt-1">Nothing is open.</p>
        ) : (
          <ol className="mt-2 divide-y divide-[rgba(30,37,40,0.15)]">
            {derived.openQuestions.map((q, i) => (
              <li key={q.decision} className="br-keep-together flex gap-3 py-3">
                <span className="w-6 shrink-0 tabular-nums">{i + 1}.</span>
                <span className="flex-1">
                  <span className="block font-semibold">{q.title}</span>
                  {q.question}
                  <span className="mt-6 block border-b border-dotted border-[rgba(30,37,40,0.5)]" />
                </span>
              </li>
            ))}
          </ol>
        )}

        <h3 className="mt-6 font-semibold">Already confirmed</h3>
        {confirmed.length === 0 ? (
          <p className="mt-1">Nothing yet.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {confirmed.map((d) => (
              <li key={d.id}>
                <span className="font-semibold">{d.title}:</span> {d.briefLine}
              </li>
            ))}
          </ul>
        )}

        {derived.exclusions.length > 0 && (
          <>
            <h3 className="mt-6 font-semibold">Not included</h3>
            <ul className="mt-2 space-y-1">
              {derived.exclusions.map((x, i) => (
                <li key={`${x.decision}-${i}`}>{x.quote || x.title}</li>
              ))}
            </ul>
          </>
        )}

        <h3 className="mt-6 font-semibold">Notes</h3>
        <div className="mt-2 h-28 rounded-md border border-dashed border-[rgba(30,37,40,0.4)]" />
      </article>
    </div>
  );
}
