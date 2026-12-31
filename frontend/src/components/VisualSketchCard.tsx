"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { LayoutSketch } from "@/lib/sketches";
import { Stance } from "./useProjectActions";

export function SketchWireframe({ variant }: { variant: LayoutSketch["variant"] }) {
  if (variant === "editorial") {
    return (
      <svg
        viewBox="0 0 280 160"
        className="h-full w-full"
        aria-hidden="true"
      >
        <rect width="280" height="160" fill="#faf6ec" />
        {/* Narrow top nav */}
        <rect x="20" y="14" width="38" height="6" rx="2" fill="#1e2528" opacity="0.7" />
        <rect x="196" y="15" width="18" height="4" rx="2" fill="#59656a" opacity="0.6" />
        <rect x="220" y="15" width="18" height="4" rx="2" fill="#59656a" opacity="0.6" />
        <rect x="244" y="15" width="16" height="4" rx="2" fill="#59656a" opacity="0.6" />
        {/* Calm text-led hero */}
        <rect x="64" y="42" width="152" height="11" rx="3" fill="#1e2528" opacity="0.88" />
        <rect x="86" y="59" width="108" height="6" rx="2" fill="#59656a" opacity="0.55" />
        <rect x="114" y="74" width="52" height="16" rx="4" fill="#b0904a" opacity="0.9" />
        {/* Single reading column + framed image below */}
        <rect x="52" y="108" width="176" height="36" rx="4" fill="#e4ded0" stroke="#c9c1ae" />
        <line x1="68" y1="120" x2="152" y2="120" stroke="#59656a" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />
        <line x1="68" y1="130" x2="196" y2="130" stroke="#59656a" strokeOpacity="0.3" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === "booking") {
    return (
      <svg viewBox="0 0 280 160" className="h-full w-full" aria-hidden="true">
        <rect width="280" height="160" fill="#faf6ec" />
        {/* What can be booked */}
        <rect x="16" y="30" width="86" height="10" rx="2.5" opacity="0.88" fill="#1e2528" />
        <rect x="16" y="46" width="74" height="5" rx="2" opacity="0.5" fill="#59656a" />
        <rect x="16" y="56" width="62" height="5" rx="2" opacity="0.4" fill="#59656a" />
        <rect x="16" y="124" width="70" height="18" rx="4" opacity="0.92" fill="#b0904a" />
        {/* Month with one day chosen */}
        <rect x="124" y="14" width="142" height="92" rx="5" fill="#efece4" stroke="#c9c1ae" />
        {Array.from({ length: 21 }, (_, i) => (
          <rect
            key={i}
            x={133 + (i % 7) * 18}
            y={34 + Math.floor(i / 7) * 22}
            width="13"
            height="14"
            rx="3"
            fill={i === 10 ? "#b0904a" : "#dcd5c4"}
          />
        ))}
        <rect x="133" y="21" width="44" height="6" rx="2" opacity="0.7" fill="#1e2528" />
        {/* Free times */}
        <rect x="124" y="118" width="42" height="16" rx="4" stroke="#b0904a" strokeOpacity="0.45" fill="#efece4" />
        <rect x="172" y="118" width="42" height="16" rx="4" stroke="#b0904a" strokeOpacity="0.45" opacity="0.85" fill="#b0904a" />
        <rect x="220" y="118" width="42" height="16" rx="4" stroke="#b0904a" strokeOpacity="0.45" fill="#efece4" />
      </svg>
    );
  }

  if (variant === "catalogue") {
    return (
      <svg viewBox="0 0 280 160" className="h-full w-full" aria-hidden="true">
        <rect width="280" height="160" fill="#faf6ec" />
        {/* Search and filters */}
        <rect x="14" y="12" width="150" height="14" rx="7" fill="#efece4" stroke="#c9c1ae" />
        <rect x="14" y="34" width="34" height="9" rx="4.5" opacity="0.85" fill="#b0904a" />
        <rect x="54" y="34" width="34" height="9" rx="4.5" fill="#dcd5c4" />
        <rect x="94" y="34" width="34" height="9" rx="4.5" fill="#dcd5c4" />
        {/* Two rows of items with prices */}
        {Array.from({ length: 8 }, (_, i) => {
          const x = 14 + (i % 4) * 64;
          const y = 52 + Math.floor(i / 4) * 54;
          return (
            <g key={i}>
              <rect x={x} y={y} width="58" height="32" rx="4" fill="#dcd5c4" stroke="#c9c1ae" />
              <rect x={x} y={y + 36} width="34" height="4" rx="2" fill="#1e2528" opacity="0.65" />
              <rect x={x} y={y + 43} width="20" height="4" rx="2" fill="#b0904a" opacity="0.9" />
            </g>
          );
        })}
      </svg>
    );
  }

  if (variant === "story") {
    return (
      <svg viewBox="0 0 280 160" className="h-full w-full" aria-hidden="true">
        <rect width="280" height="160" fill="#faf6ec" />
        {/* Pictures and words taking turns down one page */}
        <line x1="140" y1="12" x2="140" y2="148" stroke="#b0904a" strokeOpacity="0.45" strokeWidth="2" />
        {[0, 1, 2].map((i) => {
          const y = 12 + i * 48;
          const left = i % 2 === 0;
          return (
            <g key={i}>
              <rect x={left ? 16 : 156} y={y} width="108" height="38" rx="4" fill="#dcd5c4" stroke="#c9c1ae" />
              <rect x={left ? 156 : 16} y={y + 7} width="78" height="8" rx="2.5" fill="#1e2528" opacity="0.82" />
              <rect x={left ? 156 : 16} y={y + 20} width="100" height="4" rx="2" fill="#59656a" opacity="0.5" />
              <rect x={left ? 156 : 16} y={y + 28} width="84" height="4" rx="2" fill="#59656a" opacity="0.4" />
              <circle cx="140" cy={y + 19} r="4" fill="#b0904a" />
            </g>
          );
        })}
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
        <rect width="280" height="160" fill="#faf6ec" />
        {/* Full-bleed hero image area */}
        <rect x="12" y="12" width="256" height="64" rx="5" fill="#cfd9d6" stroke="#c9c1ae" />
        <circle cx="222" cy="36" r="14" fill="#b0904a" opacity="0.18" />
        <rect x="26" y="50" width="94" height="10" rx="2.5" fill="#1e2528" opacity="0.85" />
        <rect x="26" y="64" width="60" height="4" rx="2" fill="#59656a" opacity="0.6" />
        {/* 3-column visual tile grid */}
        <rect x="12" y="88" width="80" height="52" rx="4" fill="#dcd5c4" stroke="#c9c1ae" />
        <rect x="100" y="88" width="80" height="52" rx="4" fill="#dcd5c4" stroke="#c9c1ae" />
        <rect x="188" y="88" width="80" height="52" rx="4" fill="#dcd5c4" stroke="#c9c1ae" />
        <rect x="18" y="145" width="44" height="4" rx="2" fill="#59656a" opacity="0.55" />
        <rect x="106" y="145" width="48" height="4" rx="2" fill="#59656a" opacity="0.55" />
        <rect x="194" y="145" width="40" height="4" rx="2" fill="#59656a" opacity="0.55" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 280 160" className="h-full w-full" aria-hidden="true">
      <rect width="280" height="160" fill="#faf6ec" />
      {/* Split hero: offer left + action box right */}
      <rect x="14" y="18" width="128" height="10" rx="2.5" fill="#1e2528" opacity="0.88" />
      <rect x="14" y="34" width="108" height="5" rx="2" fill="#59656a" opacity="0.5" />
      <rect x="14" y="44" width="90" height="5" rx="2" fill="#59656a" opacity="0.4" />
      <rect x="14" y="57" width="66" height="15" rx="4" fill="#b0904a" opacity="0.92" />
      <rect x="160" y="14" width="106" height="62" rx="5" fill="#dcd5c4" stroke="#b5ac97" />
      <rect x="172" y="26" width="82" height="10" rx="3" fill="#faf6ec" stroke="#c9c1ae" />
      <rect x="172" y="42" width="82" height="10" rx="3" fill="#faf6ec" stroke="#c9c1ae" />
      <rect x="172" y="58" width="82" height="10" rx="3" fill="#b0904a" opacity="0.7" />
      {/* Pricing / service blocks */}
      <rect x="14" y="88" width="80" height="46" rx="4" fill="#efece4" stroke="#c9c1ae" />
      <rect x="100" y="88" width="80" height="46" rx="4" fill="#efece4" stroke="#b0904a" strokeOpacity="0.45" />
      <rect x="186" y="88" width="80" height="46" rx="4" fill="#efece4" stroke="#c9c1ae" />
      <rect x="24" y="98" width="38" height="6" rx="2" fill="#1e2528" opacity="0.75" />
      <rect x="110" y="98" width="44" height="6" rx="2" fill="#b0904a" opacity="0.85" />
      <rect x="196" y="98" width="36" height="6" rx="2" fill="#1e2528" opacity="0.75" />
      {/* Persistent mobile action bar hint */}
      <rect x="14" y="142" width="252" height="10" rx="3" fill="#b0904a" opacity="0.22" stroke="#b0904a" strokeOpacity="0.4" />
    </svg>
  );
}

export function VisualSketchCard({
  sketch,
  stances,
  onMark,
}: {
  sketch: LayoutSketch;
  stances: Record<string, Stance>;
  onMark: (traitId: string, stance: Stance) => void;
}) {
  return (
    <div>
      <figure>
        <div className="aspect-[7/4] w-full max-w-[34rem] overflow-hidden rounded-xl bg-paper">
          <SketchWireframe variant={sketch.variant} />
        </div>
        <figcaption className="mt-3 text-soft">
          {sketch.summary}
          <details className="mt-1 text-note text-dim">
            <summary className="inline-flex min-h-11 items-center underline underline-offset-4">
              Describe this picture in words
            </summary>
            <p className="pb-2 text-soft">{sketch.altDescription}</p>
          </details>
        </figcaption>
      </figure>
      <ul className="mt-5 divide-y divide-line border-y border-line">
        {sketch.traits.map((t) => {
          const stance = stances[t.id] ?? "neutral";
          return (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="min-w-[12rem] flex-1">{t.label}</span>
              <span className="flex gap-2" role="group" aria-label={t.label}>
                <button
                  type="button"
                  aria-pressed={stance === "like"}
                  onClick={() => onMark(t.id, stance === "like" ? "neutral" : "like")}
                  className={`btn font-medium ${stance === "like" ? "border-ok bg-ok-bg text-ok" : "btn-second"}`}
                >
                  <ThumbsUp size={18} aria-hidden="true" />
                  Like
                </button>
                <button
                  type="button"
                  aria-pressed={stance === "dislike"}
                  onClick={() => onMark(t.id, stance === "dislike" ? "neutral" : "dislike")}
                  className={`btn font-medium ${stance === "dislike" ? "border-clash bg-clash-bg text-clash" : "btn-second"}`}
                >
                  <ThumbsDown size={18} aria-hidden="true" />
                  Avoid
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
