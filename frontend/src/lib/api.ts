import { z } from "zod";
import { extractFindingsLocally, isPriceNotBudget, materialDate } from "./analyzer";
import { checkedReading, detectSensitiveData, ingestFindingInputs, splitLines } from "./rules";
import { FindingInput, Message } from "./schema";
import {
  AnswerLinkReply,
  ClientAnswer,
  ClientQuestion,
  CreateLinkReply,
  DeleteLinkReply,
  OpenLinkReply,
  ReadReply,
  ResultsReply,
  Rewordable,
  RewordReply,
  Topic,
} from "./wire";

/** Every call the screens make to the server. A failed one always throws. */
async function post<S extends z.ZodType>(
  path: string,
  body: object,
  reply: S,
  wait = 15_000
): Promise<z.infer<S>> {
  const response = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(wait),
    // A small request still goes out when the page is being closed.
    keepalive: path === "links/delete",
  });
  if (!response.ok) throw new Error(`${path} was refused`);
  return reply.parse(await response.json());
}

type Found = FindingInput & { start?: number };
export type Reading = { findings: Found[]; source: "ai" | "basic" };

const asMessage = (text: string) => ({ id: "", rawText: text }) as Message;

/**
 * The call notes that change a point of the brief. A note the AI only loosely
 * tied to a topic is not one of them: it is kept word for word as a remark.
 */
export function notesForPoints(text: string, findings: Found[]): Set<number> {
  const firm = findings.filter((f) => f.reading !== "vague");
  return new Set([...linesFound(text, readBasic(text).findings), ...linesFound(text, firm)]);
}

/** The lines on which these phrases really are, by the app's own rules. */
export function linesFound(text: string, findings: Found[]): Set<number> {
  return new Set(ingestFindingInputs(findings, asMessage(text), "ai", () => "").stored.map((f) => f.line));
}

/** The built-in reader: at once, without a connection, always the same result. */
export function readBasic(text: string): Reading {
  return { source: "basic", findings: extractFindingsLocally(text) };
}

export interface SecondReading {
  /** Phrases the built-in reader missed. */
  added: Found[];
  /** Phrases it took as firm, but which the AI reads as doubtful or not wanted. */
  doubted: Found[];
}

/**
 * Compares the AI's reading with the built-in one. Where both found the same
 * words the built-in phrase stays, but the more careful reading wins: it turns
 * a confirmed point into a question, never the other way round.
 */
export function compareReadings(text: string, basic: Found[], ai: Found[]): SecondReading {
  const place = (f: Found) =>
    ingestFindingInputs([f], asMessage(text), "ai", () => "").stored[0] ?? null;
  const known = basic.flatMap((f) => {
    const at = place(f);
    return at ? [{ f, at }] : [];
  });
  const added: Found[] = [];
  const doubted = new Set<Found>();
  for (const said of ai) {
    const reading = checkedReading(said.decision, said.quote, said.reading);
    if (!reading) continue;
    const f = { ...said, reading };
    const at = place(f);
    if (!at) continue;
    const line = splitLines(text)[at.line - 1];
    if (at.decision === "budget" && isPriceNotBudget(line, at.startOffset, at.endOffset)) continue;
    // "I will tell you the date on Monday" is not a date for the work.
    if (at.decision === "deadline" && /\b(?:tell|inform|let\s+you\s+know|get\s+back|update\s+you|decide)\b/i.test(at.quote)) continue;
    if (at.decision === "deadline" && materialDate(line, at.startOffset, at.endOffset)) continue;
    const same = known.filter(
      (k) =>
        k.at.line === at.line &&
        k.at.startOffset < at.endOffset &&
        k.at.endOffset > at.startOffset &&
        (k.at.decision === at.decision || at.reading === "ruled_out")
    );
    if (same.length === 0) {
      added.push(f);
      known.push({ f, at });
    } else if (at.reading !== "stated") {
      same
        .filter((k) => k.f.reading === "stated" && k.at.decision === at.decision && basic.includes(k.f))
        .forEach((k) => doubted.add(k.f));
    }
  }
  return { added, doubted: [...doubted] };
}

/** Asks the AI. Null when it cannot be used, for whatever reason. */
export async function readMore(
  text: string,
  basic: Reading,
  topics: Topic[] = [],
  wait = 50_000
): Promise<SecondReading | null> {
  if (staysPrivate(text)) return null;
  try {
    const reply = await post("read", { text, topics }, ReadReply, wait);
    return reply.source === "ai" ? compareReadings(text, basic.findings, reply.findings) : null;
  } catch {
    return null;
  }
}

/** Text with a password, key, card number or code does not leave this browser. */
export const staysPrivate = (text: string) => detectSensitiveData(text).length > 0;

/** Someone is watching a button here, so a busy AI is not waited for any longer. */
const PATIENCE = 20_000;

/** Both readers together. It never fails: at worst it is the built-in reader alone. */
export async function readText(text: string, topics: Topic[] = []): Promise<Reading> {
  const basic = readBasic(text);
  const more = await readMore(text, basic, topics, PATIENCE);
  if (!more) return basic;
  const careful = basic.findings.map((f) =>
    more.doubted.includes(f) ? { ...f, reading: "vague" as const } : f
  );
  return { source: "ai", findings: [...careful, ...more.added].sort((a, b) => a.line - b.line) };
}

/** Friendlier words for the client's questions, by topic. Empty when the AI cannot help. */
export async function rewordQuestions(questions: Rewordable[]): Promise<Record<string, string>> {
  try {
    return (await post("questions", { questions }, RewordReply, 50_000)).words;
  } catch {
    return {};
  }
}

export const linkApi = {
  create: (link: {
    clientHash: string;
    ownerHash: string;
    title: string;
    questions: ClientQuestion[];
    sketchIds: string[];
  }) => post("links/create", link, CreateLinkReply),
  open: (token: string) => post("links/open", { token }, OpenLinkReply),
  answer: (token: string, answers: ClientAnswer[], callRequested: boolean) =>
    post("links/answer", { token, answers, callRequested }, AnswerLinkReply),
  results: (key: string) => post("links/results", { key }, ResultsReply),
  delete: (key: string) => post("links/delete", { key }, DeleteLinkReply),
};
