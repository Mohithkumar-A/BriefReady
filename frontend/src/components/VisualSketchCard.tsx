"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { LayoutSketch } from "@/lib/sketches";

function SketchWireframe({ variant }: { variant: LayoutSketch["variant"] }) {
  if (variant === "editorial") {
    return (
      <svg
        viewBox="0 0 280 160"
        className="h-full w-full"
        aria-hidden="true"
      >
        <rect width="280" height="160" fill="#0f0f11" />
        {/* Narrow top nav */}
        <rect x="20" y="14" width="38" height="6" rx="2" fill="#e5e4e2" opacity="0.7" />
        <rect x="196" y="15" width="18" height="4" rx="2" fill="#888a91" opacity="0.6" />
        <rect x="220" y="15" width="18" height="4" rx="2" fill="#888a91" opacity="0.6" />
        <rect x="244" y="15" width="16" height="4" rx="2" fill="#888a91" opacity="0.6" />
        {/* Calm text-led hero */}
        <rect x="64" y="42" width="152" height="11" rx="3" fill="#f5f5f4" opacity="0.88" />
        <rect x="86" y="59" width="108" height="6" rx="2" fill="#a6a8ad" opacity="0.55" />
        <rect x="114" y="74" width="52" height="16" rx="4" fill="#c6a664" opacity="0.9" />
        {/* Single reading column + framed image below */}
        <rect x="52" y="108" width="176" height="36" rx="4" fill="#1c1c20" stroke="#2c2e33" />
        <line x1="68" y1="120" x2="152" y2="120" stroke="#a6a8ad" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />
        <line x1="68" y1="130" x2="196" y2="130" stroke="#888a91" strokeOpacity="0.3" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === "showcase") {
    return (
      <svg
        viewBox="0 0 280 160"
        className="h-full w-full"
        aria-hidden="true"
      >
        <rect width="280" height="160" fill="#0f0f11" />
        {/* Full-bleed hero image area */}
        <rect x="12" y="12" width="256" height="64" rx="5" fill="#1e1e24" stroke="#2c2e33" />
        <circle cx="222" cy="36" r="14" fill="#c6a664" opacity="0.18" />
        <rect x="26" y="50" width="94" height="10" rx="2.5" fill="#f5f5f4" opacity="0.85" />
        <rect x="26" y="64" width="60" height="4" rx="2" fill="#a6a8ad" opacity="0.6" />
        {/* 3-column visual tile grid */}
        <rect x="12" y="88" width="80" height="52" rx="4" fill="#1a1a1f" stroke="#2c2e33" />
        <rect x="100" y="88" width="80" height="52" rx="4" fill="#1a1a1f" stroke="#2c2e33" />
        <rect x="188" y="88" width="80" height="52" rx="4" fill="#1a1a1f" stroke="#2c2e33" />
        <rect x="18" y="145" width="44" height="4" rx="2" fill="#888a91" opacity="0.55" />
        <rect x="106" y="145" width="48" height="4" rx="2" fill="#888a91" opacity="0.55" />
        <rect x="194" y="145" width="40" height="4" rx="2" fill="#888a91" opacity="0.55" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 280 160" className="h-full w-full" aria-hidden="true">
      <rect width="280" height="160" fill="#0f0f11" />
      {/* Split hero: offer left + action box right */}
      <rect x="14" y="18" width="128" height="10" rx="2.5" fill="#f5f5f4" opacity="0.88" />
      <rect x="14" y="34" width="108" height="5" rx="2" fill="#a6a8ad" opacity="0.5" />
      <rect x="14" y="44" width="90" height="5" rx="2" fill="#a6a8ad" opacity="0.4" />
      <rect x="14" y="57" width="66" height="15" rx="4" fill="#c6a664" opacity="0.92" />
      <rect x="160" y="14" width="106" height="62" rx="5" fill="#1a1a1f" stroke="#3f4147" />
      <rect x="172" y="26" width="82" height="10" rx="3" fill="#0f0f11" stroke="#2c2e33" />
      <rect x="172" y="42" width="82" height="10" rx="3" fill="#0f0f11" stroke="#2c2e33" />
      <rect x="172" y="58" width="82" height="10" rx="3" fill="#c6a664" opacity="0.7" />
      {/* Pricing / service blocks */}
      <rect x="14" y="88" width="80" height="46" rx="4" fill="#161619" stroke="#2c2e33" />
      <rect x="100" y="88" width="80" height="46" rx="4" fill="#161619" stroke="#c6a664" strokeOpacity="0.45" />
      <rect x="186" y="88" width="80" height="46" rx="4" fill="#161619" stroke="#2c2e33" />
      <rect x="24" y="98" width="38" height="6" rx="2" fill="#e5e4e2" opacity="0.75" />
      <rect x="110" y="98" width="44" height="6" rx="2" fill="#d8be7e" opacity="0.85" />
      <rect x="196" y="98" width="36" height="6" rx="2" fill="#e5e4e2" opacity="0.75" />
      {/* Persistent mobile action bar hint */}
      <rect x="14" y="142" width="252" height="10" rx="3" fill="#c6a664" opacity="0.22" stroke="#c6a664" strokeOpacity="0.4" />
    </svg>
  );
}

export function VisualSketchCard({
  sketch,
  traitStances,
  onMarkTrait,
  readOnly = false,
}: {
  sketch: LayoutSketch;
  traitStances: Record<string, "like" | "dislike" | "neutral">;
  onMarkTrait: (
    sketchId: string,
    traitId: string,
    stance: "like" | "dislike" | "neutral"
  ) => void;
  readOnly?: boolean;
}) {
  return (
    <div className="flex flex-col rounded-[10px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
      <div className="aspect-[7/4] w-full border-b border-[var(--border)] bg-[var(--bg-well)]">
        <SketchWireframe variant={sketch.variant} />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h4 className="text-[15px] font-medium text-[var(--text)]">
            {sketch.name}
          </h4>
          <p className="mt-1 text-[13px] leading-snug text-[var(--text-sec)]">
            {sketch.summary}
          </p>
          <p className="sr-only">{sketch.altDescription}</p>
        </div>

        <details className="text-xs text-[var(--text-dim)]">
          <summary className="cursor-pointer select-none hover:text-[var(--text-soft)]">
            Read text description of this sketch
          </summary>
          <p className="mt-1.5 leading-relaxed text-[var(--text-sec)]">
            {sketch.altDescription}
          </p>
        </details>

        <ul className="mt-auto flex flex-col divide-y divide-[var(--border)] border-t border-[var(--border)] pt-1">
          {sketch.traits.map((trait) => {
            const stance = traitStances[trait.id] ?? "neutral";
            return (
              <li
                key={trait.id}
                className="flex flex-col gap-2 py-2.5"
              >
                <span className="text-[13px] leading-snug text-[var(--text-soft)]">
                  {trait.label}
                </span>
                {!readOnly ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onMarkTrait(
                          sketch.id,
                          trait.id,
                          stance === "like" ? "neutral" : "like"
                        )
                      }
                      aria-pressed={stance === "like"}
                      aria-label={`Like "${trait.label}"`}
                      className="br-press inline-flex items-center justify-center gap-1 rounded-[6px] border px-2 py-1.5 text-[11.5px] font-medium"
                      style={{
                        color: stance === "like" ? "var(--ok)" : "var(--text-sec)",
                        backgroundColor:
                          stance === "like" ? "var(--ok-bg)" : "transparent",
                        borderColor:
                          stance === "like"
                            ? "var(--ok-border)"
                            : "var(--border)",
                      }}
                    >
                      <ThumbsUp className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                      Like
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onMarkTrait(
                          sketch.id,
                          trait.id,
                          stance === "dislike" ? "neutral" : "dislike"
                        )
                      }
                      aria-pressed={stance === "dislike"}
                      aria-label={`Avoid "${trait.label}"`}
                      className="br-press inline-flex items-center justify-center gap-1 rounded-[6px] border px-2 py-1.5 text-[11.5px] font-medium"
                      style={{
                        color:
                          stance === "dislike" ? "var(--danger)" : "var(--text-sec)",
                        backgroundColor:
                          stance === "dislike" ? "var(--danger-bg)" : "transparent",
                        borderColor:
                          stance === "dislike"
                            ? "var(--danger-border)"
                            : "var(--border)",
                      }}
                    >
                      <ThumbsDown className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                      Avoid
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--text-dim)]">
                    {stance === "like"
                      ? "Liked"
                      : stance === "dislike"
                        ? "Avoid"
                        : "Unmarked"}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
