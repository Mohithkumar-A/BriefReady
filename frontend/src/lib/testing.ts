import { extractFindingsLocally } from "./analyzer";
import { deriveProject } from "./derive";
import { ingestFindingInputs } from "./rules";
import { Choice, DerivedProject, Message, Project } from "./schema";

const BASE_TIME = Date.UTC(2026, 11, 29, 6);
export const at = (minute: number) => new Date(BASE_TIME + minute * 60_000).toISOString();

export function makeMessage(text: string, id = "m1", minute = 0): Message {
  return {
    id,
    kind: id === "m1" ? "initial" : "follow_up",
    label: id === "m1" ? "Initial request" : "Follow-up",
    rawText: text,
    createdAt: at(minute),
    analyzedMode: "local_demo",
  };
}

/** Builds a project the way the app does, one message a minute apart. */
export function makeProject(...texts: string[]): Project {
  const messages = texts.map((t, i) => makeMessage(t, `m${i + 1}`, i * 10));
  let n = 0;
  return {
    id: "p1",
    title: "Test",
    isDesignWork: true,
    isSample: false,
    messages,
    findings: messages.flatMap((m) =>
      ingestFindingInputs(extractFindingsLocally(m.rawText), m, "ai", () => `f${++n}`)
        .stored.map((f) => ({ ...f, createdAt: m.createdAt }))
    ),
    choices: [],
    customDecisions: [],
    clientLinks: [],
    createdAt: at(0),
    updatedAt: at(0),
  };
}

type ChoiceInput = Choice extends infer C
  ? C extends Choice
    ? Omit<C, "id" | "createdAt">
    : never
  : never;

export function withChoice(p: Project, choice: ChoiceInput, minute = 5): Project {
  return {
    ...p,
    choices: [
      ...p.choices,
      { ...choice, id: `c${p.choices.length + 1}`, createdAt: at(minute) } as Choice,
    ],
  };
}

export function decision(d: DerivedProject, id: string) {
  const found = d.decisions.find((x) => x.id === id);
  if (!found) throw new Error(`No decision "${id}"`);
  return found;
}

export const review = (...texts: string[]) => deriveProject(makeProject(...texts));
