/** A sheet of paper with one highlighted line and one tick. */
export function BrandMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <path d="M6 3h14l6 6v20H6z" fill="var(--paper)" />
      <path d="M11 12h8" stroke="#e2b52f" strokeWidth="3.4" strokeLinecap="round" />
      <path
        d="m11.5 21 3.2 3.2 6.8-7"
        fill="none"
        stroke="#1f8a5b"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
