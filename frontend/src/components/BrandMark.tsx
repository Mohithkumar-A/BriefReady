import React from "react";

/**
 * Minimal geometric mark: two verification brackets framing a checked bar.
 * Monochrome stroke matching Lucide icon weight (1.75).
 */
export function BrandMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M7 4H4.5A1.5 1.5 0 0 0 3 5.5v13A1.5 1.5 0 0 0 4.5 20H7" />
      <path d="M17 4h2.5A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5H17" />
      <path d="m8.25 12.25 2.5 2.5 5-5.5" stroke="var(--accent)" />
    </svg>
  );
}
