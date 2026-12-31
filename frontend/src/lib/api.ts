import { z } from "zod";
import { extractFindingsLocally } from "./analyzer";
import { detectSensitiveData, ingestFindingInputs } from "./rules";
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

/** The lines on which these phrases really are, by the app's own rules. */
export function linesFound(text: string, findings: Found[]): Set<number> {
  return new Set(ingestFindingInputs(findings, asMessage(text), "ai", () => "").stored.map((f) => f.line));
}

/** The built-in reader: at once, without a connection, always the same result. */
export function readBasic(text: string): Reading {
  return { source: "basic", findings: extractFindingsLocally(text) };
}

/**
 * What the AI found beyond the built-in reader. Where both found the same
 * words, the built-in reader's exact phrase stays.
 */
export function addedByAi(text: string, basic: Found[], ai: Found[]): Found[] {
  const place = (f: Found) =>
    ingestFindingInputs([f], asMessage(text), "ai", () => "").stored[0] ?? null;
  const taken = basic.flatMap((f) => place(f) ?? []);
  return ai.filter((f) => {
    const at = place(f);
    if (!at) return false;
    const known = taken.some(
      (t) =>
        t.line === at.line &&
        t.startOffset < at.endOffset &&
        t.endOffset > at.startOffset &&
        (t.decision === at.decision || at.reading === "ruled_out")
    );
    if (!known) taken.push(at);
    return !known;
  });
}

/** Asks the AI. Null when it cannot be used, for whatever reason. */
export async function readMore(
  text: string,
  basic: Reading,
  topics: Topic[] = [],
  wait = 50_000
): Promise<Found[] | null> {
  // Text with a password or card number does not leave this browser.
  if (detectSensitiveData(text).length > 0) return null;
  try {
    const reply = await post("read", { text, topics }, ReadReply, wait);
    return reply.source === "ai" ? addedByAi(text, basic.findings, reply.findings) : null;
  } catch {
    return null;
  }
}

/** Someone is watching a button here, so a busy AI is not waited for any longer. */
const PATIENCE = 20_000;

/** Both readers together. It never fails: at worst it is the built-in reader alone. */
export async function readText(text: string, topics: Topic[] = []): Promise<Reading> {
  const basic = readBasic(text);
  const more = await readMore(text, basic, topics, PATIENCE);
  if (!more) return basic;
  return { source: "ai", findings: [...basic.findings, ...more].sort((a, b) => a.line - b.line) };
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
