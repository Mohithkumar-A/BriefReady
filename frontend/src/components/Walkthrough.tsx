"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { arrowPath, Box, coverPath, hasSeen, markSeen, placeNote, Screen, TOURS, TourStep } from "@/lib/tour";

const REPLAY = "briefready:walkthrough";
/** Shows the walkthrough of the open screen again. */
export const showWalkthrough = () => window.dispatchEvent(new Event(REPLAY));

function findPart(at: string[]): HTMLElement | null {
  for (const selector of at) {
    const part = [...document.querySelectorAll<HTMLElement>(selector)].find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    });
    if (part) return part;
  }
  return null;
}

/** Bars that stay at the top while the page scrolls cover whatever is under them. */
function coveredTop(part: HTMLElement): number {
  let low = 0;
  for (const bar of document.querySelectorAll<HTMLElement>("header, [data-tour-bar]")) {
    // A bar of a screen that lies underneath covers nothing.
    if (bar.closest("[inert]") || bar.contains(part) || getComputedStyle(bar).position !== "sticky") continue;
    const r = bar.getBoundingClientRect();
    if (r.height > 0 && r.top < 140) low = Math.max(low, r.bottom);
  }
  return low;
}

const PAD = 8;

/** The part's place on the screen, with a little air, and only what can be seen of it. */
function windowOn(part: HTMLElement, air: number): Box {
  const r = part.getBoundingClientRect();
  // Only what its own scrolling column shows of it.
  const column = columnOf(part)?.getBoundingClientRect();
  const top = Math.max(coveredTop(part), column?.top ?? 0);
  const foot = Math.min(window.innerHeight, column?.bottom ?? Infinity);
  return {
    left: Math.max(3, r.left - air),
    right: Math.min(window.innerWidth - 3, r.right + air),
    top: Math.max(top + 3, r.top - air),
    bottom: Math.min(foot - 3, r.bottom + air),
  };
}

/** The column a part scrolls in, when that is not the page itself. */
function columnOf(part: HTMLElement): HTMLElement | null {
  for (let el = part.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  }
  return null;
}

/** Brings a part into view with room for the note beside it. */
function bringIntoView(part: HTMLElement, noteHeight: number) {
  const column = columnOf(part);
  if (column) {
    column.scrollTo({
      top: column.scrollTop + part.getBoundingClientRect().top - column.getBoundingClientRect().top - 14,
      behavior: "instant",
    });
  }
  const r = part.getBoundingClientRect();
  const top = coveredTop(part);
  const room = noteHeight + 84;
  const seen = r.top >= top + PAD && r.bottom <= window.innerHeight - PAD;
  const beside = window.innerWidth - r.width > 860;
  if (seen && (beside || r.top - top >= room || window.innerHeight - r.bottom >= room)) return;
  const free = window.innerHeight - top - r.height - room;
  window.scrollBy({ top: r.top - top - 16 - Math.max(0, free / 2), behavior: "instant" });
}

/**
 * Shown the first time a screen is opened. The page goes dark and out of focus,
 * except for one part at a time, with a note and an arrow. Afterwards the
 * screen is the user's, and the next screen explains itself when it is opened.
 */
export function Walkthrough({ screen }: { screen: Screen }) {
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [at, setAt] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<SVGPathElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  /** Where the page and its column stood before, to put them back. */
  const placeRef = useRef<{ page: number; column: HTMLElement | null; top: number } | null>(null);
  const step = steps[at];
  const last = at === steps.length - 1;

  // Opens by itself once per screen, after the page has settled.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const open = (byHand: boolean) => {
      // Never on top of another window: it waits until that one is closed.
      if (document.querySelector("dialog[open]")) {
        if (!byHand) timer = setTimeout(() => open(false), 500);
        return;
      }
      const here = TOURS[screen].steps.filter((s) => findPart(s.at));
      if (here.length === 0) return;
      const column = here.map((s) => columnOf(findPart(s.at)!)).find((c) => c !== null) ?? null;
      placeRef.current = { page: window.scrollY, column, top: column?.scrollTop ?? 0 };
      setAt(0);
      setSteps(here);
    };
    if (!hasSeen(screen)) timer = setTimeout(() => open(false), 650);
    const again = () => open(true);
    window.addEventListener(REPLAY, again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(REPLAY, again);
    };
  }, [screen]);

  const finish = useCallback(() => {
    markSeen(screen);
    dialogRef.current?.close();
    setSteps([]);
    const place = placeRef.current;
    if (!place) return;
    window.scrollTo({ top: place.page, behavior: "instant" });
    place.column?.scrollTo({ top: place.top, behavior: "instant" });
  }, [screen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!step || !dialog) return;
    if (!dialog.open) dialog.showModal();
    // Enter goes on, it never skips.
    nextRef.current?.focus({ preventScroll: true });
    // The page behind stays where it is until the walkthrough is over.
    const hold = (e: Event) => e.preventDefault();
    dialog.addEventListener("wheel", hold, { passive: false });
    dialog.addEventListener("touchmove", hold, { passive: false });
    return () => {
      dialog.removeEventListener("wheel", hold);
      dialog.removeEventListener("touchmove", hold);
    };
  }, [step]);

  // Follows the part: news from the AI or a turned phone can move it.
  useEffect(() => {
    if (!step) return;
    let frame = 0;
    let before = "";
    let brought = false;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const part = findPart(step.at);
      const note = noteRef.current;
      if (!part || !note || !coverRef.current || !frameRef.current || !arrowRef.current) return;
      const size = { width: note.offsetWidth, height: note.offsetHeight };
      if (!brought) {
        brought = true;
        bringIntoView(part, size.height);
      }
      const seen = windowOn(part, step.flush ? 0 : PAD);
      const view = { width: window.innerWidth, height: window.innerHeight };
      const now = [...Object.values(seen), ...Object.values(size), ...Object.values(view)].map(Math.round).join();
      if (now === before) return;
      before = now;
      const { hole, ...spot } = placeNote(seen, size, view);
      coverRef.current.style.clipPath = `path(evenodd, "${coverPath(hole, view)}")`;
      Object.assign(frameRef.current.style, {
        left: `${hole.left}px`,
        top: `${hole.top}px`,
        width: `${hole.right - hole.left}px`,
        height: `${hole.bottom - hole.top}px`,
      });
      note.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`;
      arrowRef.current.setAttribute("d", arrowPath(spot.side, hole, { ...spot, ...size }));
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  if (!step) return null;
  const next = () => (last ? finish() : setAt(at + 1));
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="walkthrough-title"
      aria-describedby="walkthrough-text"
      onCancel={(e) => {
        e.preventDefault();
        finish();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") next();
        if (e.key === "ArrowLeft" && at > 0) setAt(at - 1);
      }}
      className="walkthrough br-no-print"
    >
      <div ref={coverRef} className="walkthrough-cover" />
      <div ref={frameRef} className="walkthrough-frame" onClick={next} />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
        <path key={at} ref={arrowRef} className="walkthrough-arrow" pathLength={1} />
      </svg>
      <div ref={noteRef} className="walkthrough-note">
        <p className="text-note font-medium text-ink-ask">
          {TOURS[screen].name} · {at + 1} of {steps.length}
        </p>
        <div aria-live="polite">
          <h2 id="walkthrough-title" className="mt-1 text-lead leading-snug font-semibold tracking-[-0.01em]">
            {step.title}
          </h2>
          <p id="walkthrough-text" className="mt-1 leading-normal text-[#46464c]">
            {step.text}
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          {last ? (
            <span />
          ) : (
            <button type="button" onClick={finish} className="btn btn-plain -ml-2.5 min-h-11">
              Skip
            </button>
          )}
          <div className="flex items-center gap-1.5">
            {at > 0 && (
              <button type="button" onClick={() => setAt(at - 1)} aria-label="Back" className="btn btn-plain min-h-11 min-w-11 justify-center px-2">
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
            )}
            <button ref={nextRef} type="button" onClick={next} className="btn btn-ink min-h-11 px-4">
              {last ? "Got it" : "Next"}
              {!last && <ArrowRight size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
