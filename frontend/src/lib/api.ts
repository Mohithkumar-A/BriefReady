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

export type Reading = { findings: Array<FindingInput & { start?: number }>; source: "ai" | "basic" };

/** How many of these phrases are really in the text, by the app's own rules. */
export function linesFound(text: string, findings: Reading["findings"]): Set<number> {
  const message = { id: "", rawText: text } as Message;
  return new Set(ingestFindingInputs(findings, message, "ai", () => "").stored.map((f) => f.line));
}

/**
 * Reads a message with AI, or with the built-in word lists when the AI cannot
 * be used. It never fails: the person always gets a result to work with.
 */
export async function readText(text: string, topics: Topic[] = []): Promise<Reading> {
  const basic = (): Reading => ({ source: "basic", findings: extractFindingsLocally(text) });
  // Text with a password or card number does not leave this browser.
  if (detectSensitiveData(text).length > 0) return basic();
  try {
    const reply = await post("read", { text, topics }, ReadReply, 50_000);
    if (reply.source === "basic") return basic();
    // An empty reading of a message in which the word lists find something is a miss.
    if (linesFound(text, reply.findings).size === 0 && basic().findings.length > 0) return basic();
    return reply;
  } catch {
    return basic();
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
