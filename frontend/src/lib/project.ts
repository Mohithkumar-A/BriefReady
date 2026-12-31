import { extractFindingsLocally } from "./analyzer";
import type { Reading } from "./api";
import { ingestFindingInputs } from "./rules";
import { SampleRequest } from "./samples";
import { Choice, Message, Project, StoredFinding } from "./schema";
import { createEmptyProject, makeId } from "./storage";

const BUSINESS =
  /\b(clinic|hospital|pharmacy|restaurant|caf[eé]|bakery|salon|spa|gym|yoga studio|school|college|academy|hotel|resort|boutique|studio|agency|law firm|travel agency|shop|store|farm|temple|church|ngo)\b/i;
const GREETING =
  /^(?:hi|hii+|hello|hey|dear|greetings|namaste|vanakkam|good\s+(?:morning|afternoon|evening)|hope|thanks|thank\s+you|sorry)\b/i;
const MAX_TITLE = 52;

/** Cuts between words, never inside one. */
function shorten(text: string): string {
  if (text.length <= MAX_TITLE) return text;
  const cut = text.slice(0, MAX_TITLE - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 20)).replace(/[\s,;:–-]+$/, "")}…`;
}

/** "Clinic website" when the message says both, or else its first useful words. */
export function titleFrom(text: string): string {
  const what = extractFindingsLocally(text).find(
    (f) => f.decision === "deliverable" && f.reading !== "ruled_out"
  )?.quote;
  const kinds = [...text.matchAll(new RegExp(BUSINESS.source, "gi"))].map((m) => m[1].toLowerCase());
  if (what && kinds.length > 0) {
    // In "an online store for our bakery" the bakery is the news.
    const who = kinds.find((k) => !what.toLowerCase().includes(k));
    const name = who ? `${who} ${what}`.toLowerCase() : what;
    return shorten(name[0].toUpperCase() + name.slice(1));
  }
  const parts = text
    .split(/\r?\n|(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return "Untitled request";
  return shorten(parts.find((p) => !GREETING.test(p)) ?? parts[0]);
}

/** Reads one message. In hand-marking mode nothing is read automatically. */
export function readMessage(
  rawText: string,
  kind: Message["kind"],
  label: string,
  byHand = false,
  reading?: Reading
): { message: Message; findings: StoredFinding[] } {
  const message: Message = {
    id: makeId("msg"),
    kind,
    label,
    rawText,
    createdAt: new Date().toISOString(),
    analyzedMode: byHand ? "manual_fallback" : reading?.source === "ai" ? "api" : "local_demo",
  };
  const inputs = byHand ? [] : reading?.findings ?? extractFindingsLocally(rawText);
  const { stored } = ingestFindingInputs(inputs, message, "ai", () => makeId("f"));
  return { message, findings: stored };
}

export function buildProject(
  rawText: string,
  options: {
    isDesignWork?: boolean;
    byHand?: boolean;
    sample?: SampleRequest;
    reading?: Reading;
  } = {}
): Project {
  const { sample } = options;
  const { message, findings } = readMessage(
    rawText,
    "initial",
    sample ? "Client's message (example)" : "Client's message",
    options.byHand,
    options.reading
  );
  return {
    ...createEmptyProject(
      sample?.title ?? titleFrom(rawText),
      sample?.isDesignWork ?? options.isDesignWork ?? true
    ),
    isSample: Boolean(sample),
    sampleLabel: sample?.tag,
    messages: [message],
    findings,
  };
}

/**
 * The same reading with fixed ids and dates, for the example on the first
 * screen: the server and the browser must produce exactly the same page.
 */
export function exampleProject(sample: SampleRequest): Project {
  const time = "2026-12-29T06:00:00.000Z";
  const message: Message = {
    id: sample.id,
    kind: "initial",
    label: "Example",
    rawText: sample.text,
    createdAt: time,
    analyzedMode: "local_demo",
  };
  let n = 0;
  const { stored } = ingestFindingInputs(
    extractFindingsLocally(sample.text),
    message,
    "ai",
    () => `${sample.id}-${++n}`,
    time
  );
  return {
    id: sample.id,
    title: sample.title,
    isDesignWork: sample.isDesignWork,
    isSample: true,
    messages: [message],
    findings: stored,
    choices: [],
    customDecisions: [],
    clientLinks: [],
    createdAt: time,
    updatedAt: time,
  };
}

/** Undo: drops what was chosen about one topic after the given choices, and nothing else. */
export function withoutNew(choices: Choice[], known: Set<string>, decision: string): Choice[] {
  return choices.filter((c) => known.has(c.id) || !("decision" in c) || c.decision !== decision);
}
