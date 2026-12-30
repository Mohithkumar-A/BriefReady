"use client";

import { ArrowRight, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { deriveProject } from "@/lib/derive";
import { exampleProject } from "@/lib/project";
import { SAMPLE_REQUESTS, SampleRequest } from "@/lib/samples";
import { MessageText } from "./MessageText";
import { Status, statusOf } from "./ui";

/** A real sample, read by the same rules as any message pasted into the box. */
export function LiveExample({ onOpen }: { onOpen: (sample: SampleRequest) => void }) {
  const [index, setIndex] = useState(1);
  const [run, setRun] = useState(0);
  const sample = SAMPLE_REQUESTS[index];
  const project = useMemo(() => exampleProject(sample), [sample]);
  const derived = useMemo(() => deriveProject(project), [project]);

  // A short, honest cut of the result: a little of each kind, most telling first.
  const lines = (
    [
      ["confirmed", 2],
      ["conflict", 1],
      ["unclear", 1],
      ["missing", 1],
    ] as const
  ).flatMap(([kind, n]) => derived.decisions.filter((d) => statusOf(d) === kind).slice(0, n));
  const excluded = derived.exclusions.map((x) => x.quote).join(", ");

  return (
    <section aria-labelledby="example-title" className="rounded-2xl bg-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="example-title" className="font-display text-lead font-semibold">
          See it work on an example
        </h2>
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          className="btn btn-quiet"
          aria-label="Play the example again"
        >
          <RotateCcw size={18} aria-hidden="true" />
          Replay
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Choose an example">
        {SAMPLE_REQUESTS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className={`btn font-medium ${i === index ? "border-accent bg-ok-bg text-text" : "btn-second"}`}
          >
            {s.tag}
          </button>
        ))}
      </div>

      <div key={`${sample.id}-${run}`}>
        <div className="mt-5 rounded-2xl rounded-tl-sm bg-raised px-4 py-3.5 text-body text-text">
          <MessageText message={project.messages[0]} derived={derived} animate />
        </div>

        <ul className="mt-4 divide-y divide-[rgba(30,37,40,0.12)] rounded-lg bg-paper px-4 py-1.5 text-paper-ink">
          {lines.map((d, i) => {
            const kind = statusOf(d);
            return (
              <li
                key={d.id}
                className="enter-later flex items-baseline justify-between gap-4 py-2.5 text-note"
                style={{ "--i": i } as React.CSSProperties}
              >
                <span className="min-w-0">
                  <span className="font-semibold">{d.title}: </span>
                  {kind === "conflict" && d.conflict
                    ? `“${d.conflict.findingA.quote}” or “${d.conflict.findingB.quote}”?`
                    : kind === "confirmed"
                      ? d.briefLine
                      : kind === "unclear"
                        ? `only “${d.quotes[0]}”`
                        : "not mentioned"}
                </span>
                <PaperStatus kind={kind} />
              </li>
            );
          })}
          {excluded && (
            <li
              className="enter-later flex items-baseline justify-between gap-4 py-2.5 text-note"
              style={{ "--i": lines.length } as React.CSSProperties}
            >
              <span className="min-w-0 break-words">{excluded}</span>
              <PaperStatus kind="ruled_out" />
            </li>
          )}
        </ul>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[34ch] text-note text-dim">{sample.description}</p>
        <button type="button" onClick={() => onOpen(sample)} className="btn btn-second">
          Try this example
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

const PAPER_COLOR = {
  confirmed: "#0b6b45",
  conflict: "#a5341a",
  unclear: "#7a5600",
  missing: "#4d575c",
  ruled_out: "#4d575c",
};

/** The same icon and word, in inks dark enough for paper. */
export function PaperStatus({ kind }: { kind: ReturnType<typeof statusOf> }) {
  return (
    <span className="[&>span]:text-inherit" style={{ color: PAPER_COLOR[kind] }}>
      <Status kind={kind} />
    </span>
  );
}
