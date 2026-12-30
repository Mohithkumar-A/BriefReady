"use client";

import { ArrowRight, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { deriveProject } from "@/lib/derive";
import { exampleProject } from "@/lib/project";
import { SAMPLE_REQUESTS, SampleRequest } from "@/lib/samples";
import { MessageText } from "./MessageText";
import { statusOf } from "./ui";

/** A real sample, read by the same rules as any message pasted into the box. */
export function LiveExample({ onOpen }: { onOpen: (sample: SampleRequest) => void }) {
  const [index, setIndex] = useState(1);
  const [run, setRun] = useState(0);
  const sample = SAMPLE_REQUESTS[index];
  const project = useMemo(() => exampleProject(sample), [sample]);
  const derived = useMemo(() => deriveProject(project), [project]);

  // A short, honest cut of the result: what is known first, then what to ask.
  const lines = (
    [
      ["confirmed", 3],
      ["conflict", 1],
      ["unclear", 1],
      ["missing", 1],
    ] as const
  ).flatMap(([kind, n]) => derived.decisions.filter((d) => statusOf(d) === kind).slice(0, n));

  return (
    <section
      aria-labelledby="example-title"
      className="on-paper rounded-t-[1.25rem] bg-paper px-4 pt-6 pb-10 text-ink sm:px-8 lg:min-h-[calc(100dvh-52px)] lg:rounded-tr-none lg:px-12 lg:pt-10"
    >
      <div className="mx-auto max-w-[36rem] lg:mx-0 lg:max-w-[40rem]">
        <h2 id="example-title" className="text-lead font-semibold">
          See it on an example
        </h2>
        <div className="mt-2 flex flex-wrap gap-x-5" role="group" aria-label="Choose an example">
          {SAMPLE_REQUESTS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className={`min-h-11 border-b-[3px] font-medium transition-colors ${
                i === index
                  ? "border-[var(--accent-deep)] text-ink"
                  : "border-transparent text-ink-soft hover:text-ink"
              }`}
            >
              {s.tag}
            </button>
          ))}
        </div>

        <div key={`${sample.id}-${run}`}>
          <div className="two-tone mt-4 rounded-xl rounded-tl-sm bg-[var(--bg-panel)] px-5 py-4 text-text">
            <MessageText message={project.messages[0]} derived={derived} animate />
          </div>
          <dl className="mt-3">
            {lines.map((d, i) => {
              const kind = statusOf(d);
              const known = kind === "confirmed";
              return (
                <div
                  key={d.id}
                  className="enter-later grid gap-x-5 border-b border-ink-line py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)]"
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <dt className="font-medium text-ink-soft">{d.title}</dt>
                  <dd className={`min-w-0 font-medium break-words ${known ? "" : "text-ink-ask"}`}>
                    {known
                      ? d.briefLine
                      : kind === "conflict" && d.conflict
                        ? `${d.conflict.findingA.quote} or ${d.conflict.findingB.quote}?`
                        : d.ask}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onOpen(sample)} className="btn btn-ink">
            Try this example
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setRun((r) => r + 1)}
            className="btn btn-plain"
            aria-label="Replay the example"
          >
            <RotateCcw size={17} aria-hidden="true" />
            Replay
          </button>
        </div>
      </div>
    </section>
  );
}
