/** What the walkthrough says on each screen, and what it points at. */
export type Screen = "start" | "check" | "ask" | "reply" | "call" | "brief";

export interface TourStep {
  /** The first visible match is pointed at. A step with nothing on the page is left out. */
  at: string[];
  /** Points at every match at once, each with its own arrow. */
  together?: boolean;
  /** For a part that fills its side of the screen, with no air around it. */
  flush?: boolean;
  title: string;
  text?: string;
  /** Two things of the same rank, side by side. */
  pair?: { title: string; text: string }[];
}

const tour = (...names: string[]) => names.map((name) => `[data-tour="${name}"]`);

export const TOURS: Record<Screen, { name: string; steps: TourStep[] }> = {
  start: {
    name: "Paste",
    steps: [
      {
        at: tour("paste", "samples"),
        together: true,
        title: "Paste your client's message",
        text: "Copy it from WhatsApp or email, just as they wrote it, and press Check request. No message yet? Tap a sample below.",
      },
    ],
  },
  check: {
    name: "Check",
    steps: [
      { at: tour("words"), flush: true, title: "Your client's words", text: "Green is clear, gold needs an answer, red clashes, and crossed out is not wanted. Tap a marked phrase to open it." },
      {
        at: tour("point"),
        title: "One question at a time",
        text: "Tap an answer, or type your own and press Save. Don't know it? Ask the client, leave it out, or skip it for now.",
      },
    ],
  },
  ask: {
    name: "Ask",
    steps: [
      { at: tour("stages"), title: "Three small stages", text: "Send the questions, check the reply, then call about whatever is left." },
      {
        at: tour("sketches"),
        title: "Let your client show you the look",
        text: "Looks are hard to put into words. Your client sees three layouts and taps the one they prefer.",
      },
      {
        at: tour("link", "message"),
        together: true,
        title: "Two ways to ask",
        pair: [
          {
            title: "Create client link",
            text: "Makes a real link that opens on any phone, with no account. Send it, or press Open link and answer as your client to try it. The answers come back here by themselves.",
          },
          {
            title: "Copy message",
            text: "Copies the same questions as text. Paste it into WhatsApp, and update BriefReady with their replies.",
          },
        ],
      },
    ],
  },
  reply: {
    name: "Check reply",
    steps: [
      {
        at: tour("paste-reply"),
        title: "Sent the message yourself?",
        text: "If you used the copied message instead of the link, paste your client's reply here. The app picks out the answers.",
      },
    ],
  },
  call: {
    name: "Call sheet",
    steps: [{ at: tour("sheet"), title: "Your call sheet", text: "Fill in the answers while you talk to your client." }],
  },
  brief: {
    name: "Brief",
    steps: [
      {
        at: tour("sheet"),
        title: "Everything here can be edited",
        text: "Click the title, any line or the checklist, and type. You can also make words bold or italic, use bullets, and add sections.",
      },
      {
        at: tour("share"),
        title: "Export it or copy it",
        text: "Export as PDF saves or prints the brief in the template you picked. Copy Brief copies the text, ready to paste anywhere.",
      },
    ],
  },
};

const KEY = "briefready.walkthrough.v2";
/** Keeps working for this visit when the browser refuses to save. */
const seenNow = new Set<string>();

export function hasSeen(screen: Screen): boolean {
  if (seenNow.has(screen)) return true;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) && saved.includes(screen);
  } catch {
    return false;
  }
}

export function markSeen(screen: Screen): void {
  seenNow.add(screen);
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    const list = Array.isArray(saved) ? saved.filter((s) => typeof s === "string") : [];
    localStorage.setItem(KEY, JSON.stringify([...new Set([...list, screen])]));
  } catch {
    // Seen for this visit only.
  }
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
type Side = "below" | "above" | "right" | "left" | "over";

/** Less of a part than this would not show what it is. */
const LEAST = 88;

/** Room for the arrow between the note and what it points at. */
const GAP = 58;
const EDGE = 12;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, Math.max(low, high)));

/** Where the note goes: beside the part it explains, never on top of it when there is room. */
export function placeNote(
  hole: Box,
  note: { width: number; height: number },
  view: { width: number; height: number },
  mayTuck = false
): { side: Side; left: number; top: number; hole: Box; tucked?: boolean } {
  const midX = (hole.left + hole.right) / 2;
  const midY = (hole.top + hole.bottom) / 2;
  // A little to the side, so that the arrow can curve.
  const lean = midX < view.width / 2 ? 44 : -44;
  const left = clamp(midX - note.width / 2 + lean, EDGE, view.width - note.width - EDGE);
  const top = clamp(midY - note.height / 2, EDGE, view.height - note.height - EDGE);
  const spots: Record<Exclude<Side, "over">, { fits: boolean; left: number; top: number }> = {
    below: { fits: hole.bottom + GAP + note.height + EDGE <= view.height, left, top: hole.bottom + GAP },
    above: { fits: hole.top - GAP - note.height - EDGE >= 0, left, top: hole.top - GAP - note.height },
    right: { fits: hole.right + GAP + note.width + EDGE <= view.width, left: hole.right + GAP, top },
    left: { fits: hole.left - GAP - note.width - EDGE >= 0, left: hole.left - GAP - note.width, top },
  };
  const tall = hole.bottom - hole.top > hole.right - hole.left;
  const order = tall ? (["right", "left", "below", "above"] as const) : (["below", "above", "right", "left"] as const);
  for (const side of order) {
    const { fits, ...at } = spots[side];
    if (fits) return { side, ...at, hole };
  }
  // Almost enough room beside a wide part: the note may lie over a little of its upper corner.
  const roomRight = view.width - hole.right;
  const side = roomRight >= hole.left ? "right" : "left";
  if (mayTuck && Math.max(roomRight, hole.left) + (hole.right - hole.left) * 0.2 >= note.width + EDGE && hole.right - hole.left > note.width * 1.5) {
    return {
      side,
      tucked: true,
      left: side === "right" ? view.width - note.width - EDGE : EDGE,
      top: clamp(hole.top, EDGE, view.height - note.height - EDGE),
      hole,
    };
  }
  // A part that fills the screen: its beginning is shown, and the note goes below that.
  const cut = view.height - note.height - EDGE - GAP;
  if (cut - hole.top >= LEAST) {
    return { side: "below", left, top: cut + GAP, hole: { ...hole, bottom: cut } };
  }
  // Or its end, with the note above, at the foot of a small page.
  const from = EDGE + note.height + GAP;
  if (hole.bottom - from >= LEAST) {
    return { side: "above", left, top: EDGE, hole: { ...hole, top: from } };
  }
  return { side: "over", hole, left: clamp(midX - note.width / 2, EDGE, view.width - note.width - EDGE), top: view.height - note.height - EDGE };
}

/** The curved line from the note to the part, and the two strokes of its head. */
export function arrowPath(
  side: Side,
  hole: Box,
  note: { left: number; top: number; width: number; height: number }
): string {
  const right = note.left + note.width;
  const bottom = note.top + note.height;
  const inX = (x: number) => clamp(x, hole.left + 14, hole.right - 14);
  const inY = (y: number) => clamp(y, hole.top + 14, hole.bottom - 14);
  const midX = (hole.left + hole.right) / 2;
  let from: [number, number];
  let to: [number, number];
  let bend: [number, number];
  const out = side === "right" ? 1 : -1;
  const edge = out > 0 ? hole.right : hole.left;
  const drop = clamp(edge + out * 60, note.left + 24, right - 24);
  if ((side === "right" || side === "left") && hole.top > bottom && (drop - edge) * out > 24) {
    // The part lies lower than the note: go down outside it, so the arrow crosses nothing.
    from = [drop, bottom + 4];
    to = [edge + out * 7, (hole.top + hole.bottom) / 2];
    bend = [drop, to[1]];
  } else if (side === "right" || side === "left") {
    const x = side === "right" ? note.left : right;
    const y = clamp((hole.top + hole.bottom) / 2, note.top + 24, bottom - 24);
    from = [x - (side === "right" ? 4 : -4), y];
    // A note that lies over the edge points further in.
    to = [side === "right" ? Math.min(hole.right + 7, x - 40) : Math.max(hole.left - 7, x + 40), inY(y - 22)];
    bend = [(from[0] + to[0]) / 2, from[1] + 10];
  } else {
    const up = side !== "above";
    const x = clamp(midX, note.left + 34, right - 34);
    from = [x, up ? note.top - 4 : bottom + 4];
    // Over a large part the arrow reaches a little way into it.
    to = [inX(midX), side === "over" ? note.top - 46 : up ? hole.bottom + 7 : hole.top - 7];
    const sway = Math.abs(to[0] - from[0]) < 24 ? 20 : 0;
    bend = [from[0] + sway, (from[1] + to[1]) / 2];
  }
  const angle = Math.atan2(to[1] - bend[1], to[0] - bend[0]);
  const head = [2.5, -2.5]
    .map((turn) => `${(to[0] + 11 * Math.cos(angle + turn)).toFixed(1)} ${(to[1] + 11 * Math.sin(angle + turn)).toFixed(1)}`);
  return `M${from.map(Math.round).join(" ")} Q${bend.map(Math.round).join(" ")} ${to.map(Math.round).join(" ")} M${head[0]} L${to.map(Math.round).join(" ")} L${head[1]}`;
}

/** The dark, blurred cover with a rounded window in it. The shape always has the same parts, so it can glide. */
export function coverPath(hole: Box, view: { width: number; height: number }, r = 12): string {
  const { left: l, top: t, right: R, bottom: b } = hole;
  const c = Math.max(0, Math.min(r, (R - l) / 2, (b - t) / 2));
  const n = (v: number) => v.toFixed(1);
  return (
    `M0 0 L${view.width} 0 L${view.width} ${view.height} L0 ${view.height} Z ` +
    `M${n(l + c)} ${n(t)} L${n(R - c)} ${n(t)} Q${n(R)} ${n(t)} ${n(R)} ${n(t + c)} L${n(R)} ${n(b - c)} Q${n(R)} ${n(b)} ${n(R - c)} ${n(b)} ` +
    `L${n(l + c)} ${n(b)} Q${n(l)} ${n(b)} ${n(l)} ${n(b - c)} L${n(l)} ${n(t + c)} Q${n(l)} ${n(t)} ${n(l + c)} ${n(t)} Z`
  );
}
