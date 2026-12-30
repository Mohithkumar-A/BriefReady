"use client";

import { BRIEF_SECTIONS } from "@/lib/format";
import { DecisionView, DerivedProject } from "@/lib/schema";
import { PaperStatus } from "./LiveExample";
import { statusOf } from "./ui";

/** The brief as it stands right now, filling in while questions are answered. */
export function BriefPreview({
  title,
  derived,
  current,
  justSettled,
}: {
  title: string;
  derived: DerivedProject;
  current?: string | null;
  justSettled?: string | null;
}) {
  const byId = new Map(derived.decisions.map((d) => [d.id, d]));
  const groups = BRIEF_SECTIONS.map((s) => ({
    title: s.title,
    rows: [
      ...s.ids.map((id) => byId.get(id)).filter((d): d is DecisionView => d !== undefined),
      ...(s.title === "Scope of Work" ? derived.decisions.filter((d) => d.isCustom) : []),
    ].filter((d) => d.status !== "ruled_out"),
  })).filter((g) => g.rows.length > 0);

  return (
    <div className="rounded-lg bg-paper px-5 py-5 text-paper-ink">
      <h2 className="font-display text-lead leading-snug font-semibold">{title}</h2>
      {groups.map((g) => (
        <section key={g.title} className="mt-4">
          <h3 className="text-note font-semibold text-[#5c5c64]">{g.title}</h3>
          <ul className="mt-1">
            {g.rows.map((d) => {
              const kind = statusOf(d);
              const done = kind === "confirmed";
              return (
                <li
                  key={d.id}
                  className={`flex items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-note ${
                    d.id === current ? "bg-[#f7e08c]" : ""
                  } ${d.id === justSettled ? "line-settled" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="font-semibold">{d.title}</span>
                    {done && <span className="block break-words">{d.briefLine}</span>}
                  </span>
                  <PaperStatus kind={kind} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {derived.exclusions.length > 0 && (
        <section className="mt-4">
          <h3 className="text-note font-semibold text-[#5c5c64]">Out of Scope</h3>
          <ul className="mt-1 px-2 text-note">
            {derived.exclusions.map((x, i) => (
              <li key={`${x.decision}-${i}`} className="py-1">
                {x.quote || x.title}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
