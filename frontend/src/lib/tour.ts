/** What the walkthrough says on each screen, and what it points at. */
export type Screen = "start" | "check" | "ask" | "reply" | "call" | "brief" | "export";

export interface TourStep {
  /** The first visible match is pointed at. A step with nothing on the page is left out. */
  at: string[];
  /** For a part that fills its side of the screen, with no air around it. */
  flush?: boolean;
  title: string;
  text: string;
}

const tour = (...names: string[]) => names.map((name) => `[data-tour="${name}"]`);

export const TOURS: Record<Screen, { name: string; steps: TourStep[] }> = {
  start: {
    name: "Paste",
    steps: [
      { at: tour("steps"), title: "Four steps", text: "Paste, Check, Ask, Brief. You can come back to any of them later." },
      { at: tour("paste"), title: "Paste your client's message", text: "Copy it from WhatsApp or email, just as they wrote it." },
      { at: tour("go"), title: "Then press Check request", text: "You will see what is clear, what is unclear and what is missing." },
      { at: tour("samples"), title: "No message yet?", text: "Tap a sample to try the app with one." },
      { at: tour("import"), title: "Saved a project before?", text: "Open its file here to carry on." },
    ],
  },
  check: {
    name: "Check",
    steps: [
      { at: tour("words"), flush: true, title: "Your client's words", text: "Green is clear, gold needs an answer, red clashes, and crossed out is not wanted. Tap a marked phrase to open it." },
      { at: tour("point"), title: "One question at a time", text: "Tap an answer, or type your own and press Save. The next question opens by itself." },
      { at: tour("point-more"), title: "Don't know the answer?", text: "Ask the client, leave it out of the project, or skip it for now." },
      { at: tour("left"), title: "See what is left", text: "Blanks still need an answer. All points shows the full list, where you can add your own." },
      { at: tour("ask-all"), title: "Ready to ask?", text: "This takes every open point to the Ask step, already written as questions." },
    ],
  },
  ask: {
    name: "Ask",
    steps: [
      { at: tour("stages"), title: "Three small stages", text: "Send the questions, check the reply, then call about whatever is left." },
      { at: tour("questions"), title: "Your questions are written", text: "Untick any you don't want to send." },
      { at: tour("to-call"), title: "Easier to talk about?", text: "This moves a question to your call sheet." },
      { at: tour("sketches"), title: "Three layout sketches", text: "Your client taps the one closest to what they have in mind." },
      { at: tour("link"), title: "Send one link", text: "Your client answers on their phone, and the answers appear here by themselves." },
      { at: tour("message"), title: "Or send a message", text: "Copy the questions and paste them into WhatsApp." },
      { at: tour("got-reply"), title: "Already got a reply?", text: "Go here to paste it. The app picks out the answers." },
    ],
  },
  reply: {
    name: "Check reply",
    steps: [
      { at: tour("quick-check"), title: "What they answered", text: "Look through each answer. Anything doubtful can go to the call sheet." },
      { at: tour("paste-reply"), title: "Paste their reply", text: "Copy it from WhatsApp or email, then press Check reply." },
      { at: tour("to-sheet"), title: "Then see what is left", text: "Points without an answer go on one call sheet." },
    ],
  },
  call: {
    name: "Call sheet",
    steps: [
      { at: tour("settled"), title: "How far you are", text: "See how many points are confirmed, clashing or waiting for the call." },
      { at: tour("sheet"), title: "Your call sheet", text: "Fill in the answers while you talk to your client." },
      { at: tour("call-notes"), title: "Anything else they said?", text: "Type it here. It goes into the brief, so nothing is forgotten." },
      { at: tour("save-call"), title: "Save it all", text: "This puts every answer into the brief." },
    ],
  },
  brief: {
    name: "Brief",
    steps: [
      { at: tour("glance"), title: "The short version", text: "How much is clear, and what is still open." },
      { at: tour("line", "line-open"), title: "Click any line to change it", text: "Below each answer you see where it came from." },
      { at: tour("excluded"), title: "What is not included", text: "Only things your client said no to, or that you left out." },
      { at: tour("checklist"), title: "Your checklist", text: "Tick things off as you hand them over. You can add your own." },
      { at: tour("edit-tools"), title: "Make it yours", text: "Add a section, style your text, or switch the page to dark." },
      { at: tour("share"), title: "Share the brief", text: "Save it as a PDF in one of six looks, or copy the text. Open points can go to your client from here too." },
      { at: tour("sign"), title: "Agree on it", text: "Print the brief and sign here together, before the work starts." },
    ],
  },
  export: {
    name: "Save as PDF",
    steps: [
      { at: tour("templates"), title: "Pick a look", text: "Each small picture is your own brief." },
      { at: tour("paper-colours"), title: "Make it yours", text: "Choose a colour and a background, and add your logo." },
      { at: tour("paper-parts"), title: "Decide what goes in", text: "Leave out what your client does not need to see." },
      { at: tour("save-pdf"), title: "Save it", text: "Your print window opens. Choose Save as PDF there." },
    ],
  },
};

const KEY = "briefready.walkthrough.v1";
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
  view: { width: number; height: number }
): { side: Side; left: number; top: number; hole: Box } {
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
  if (side === "right" || side === "left") {
    const x = side === "right" ? note.left : right;
    const y = clamp((hole.top + hole.bottom) / 2, note.top + 24, bottom - 24);
    from = [x - (side === "right" ? 4 : -4), y];
    to = [side === "right" ? hole.right + 7 : hole.left - 7, inY(y - 22)];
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
