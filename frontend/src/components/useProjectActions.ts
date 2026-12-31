"use client";

import { useMemo } from "react";
import { deriveProject } from "@/lib/derive";
import { readMessage, withoutNew } from "@/lib/project";
import { ingestFindingInputs } from "@/lib/rules";
import {
  AIReading,
  BriefSection,
  Choice,
  ClientLink,
  ConflictRecord,
  Priority,
  Project,
} from "@/lib/schema";
import { generateSecureToken, makeId } from "@/lib/storage";
import { workspace } from "@/lib/workspace";

type NewChoice = Choice extends infer C
  ? C extends Choice
    ? Omit<C, "id" | "createdAt">
    : never
  : never;

export type Stance = "like" | "dislike" | "neutral";
export type TraitMap = Record<string, Record<string, Stance>>;
export type ClientAnswer = { decision: string; text: string };
export type SaveClientOptions = {
  requestCall?: boolean;
  skippedDecisions?: string[];
  clientNote?: string;
};

const LINK_DAYS = 14;

function change(projectId: string, fn: (p: Project) => Project): void {
  workspace.update((store) => ({
    ...store,
    projects: store.projects.map((p) =>
      p.id === projectId ? { ...fn(p), updatedAt: new Date().toISOString() } : p
    ),
  }));
}

function stamped(choices: NewChoice[]): Choice[] {
  const createdAt = new Date().toISOString();
  return choices.map((c) => ({ ...c, id: makeId("ch"), createdAt }) as Choice);
}

function choose(projectId: string, ...choices: NewChoice[]): void {
  change(projectId, (p) => ({ ...p, choices: [...p.choices, ...stamped(choices)] }));
}

export type LinkState = "open" | "answered" | "closed";

/** A deleted or expired link is closed, and a link can be answered once. */
export function linkState(link: ClientLink | undefined, now = Date.now()): LinkState {
  if (!link || link.revokedAt || new Date(link.expiresAt).getTime() < now) return "closed";
  return link.submittedAt ? "answered" : "open";
}

/**
 * Saves a client's confirmed answers, if the link still accepts them. The link
 * is looked up again at that moment: it may have been deleted while the client
 * was typing. Returns how the link stood; only "open" means it was saved.
 */
export function saveClientAnswers(
  projectId: string,
  linkId: string,
  answers: ClientAnswer[],
  traits: TraitMap,
  options?: SaveClientOptions
): LinkState {
  const skipped =
    options?.requestCall && options.skippedDecisions?.length
      ? Array.from(new Set(options.skippedDecisions))
      : [];
  const nextChoices: NewChoice[] = [
    ...answers.map((a): NewChoice => ({
      type: "client_confirm_answer",
      decision: a.decision,
      answerText: a.text,
    })),
    ...Object.entries(traits).flatMap(([sketchId, marks]) =>
      Object.entries(marks).map(([traitId, stance]): NewChoice => ({
        type: "visual_trait_mark",
        sketchId,
        traitId,
        stance,
        actor: "client",
      }))
    ),
    ...skipped.map((decision): NewChoice => ({
      type: "route_to_call",
      decision,
      direct: true,
    })),
  ];
  const found: { state: LinkState } = { state: "closed" };
  workspace.update((store) => {
    const project = store.projects.find((p) => p.id === projectId);
    found.state = linkState(project?.clientLinks.find((l) => l.id === linkId));
    if (!project || found.state !== "open") return store;
    const now = new Date().toISOString();
    const next: Project = {
      ...project,
      choices: [...project.choices, ...stamped(nextChoices)],
      clientLinks: project.clientLinks.map((l) =>
        l.id === linkId
          ? {
              ...l,
              submittedAt: now,
              ...(options?.clientNote ? { clientNote: options.clientNote } : {}),
            }
          : l
      ),
      updatedAt: now,
    };
    return { ...store, projects: store.projects.map((p) => (p.id === projectId ? next : p)) };
  });
  return found.state;
}

/** Everything a person can do to one project. Every choice is added, none is overwritten. */
export function useProjectActions(projectId: string) {
  return useMemo(
    () => ({
      setStatus(
        decision: string,
        status: "confirmed" | "unclear" | "ruled_out",
        value?: string
      ) {
        choose(projectId, { type: "set_status", decision, status, value, actor: "freelancer" });
      },

      editLine(decision: string, text: string) {
        choose(projectId, { type: "edit_brief_line", decision, text });
      },

      askClient(decision: string, include: boolean) {
        choose(projectId, { type: "ask_client", decision, include });
      },

      askAllClient(decisions: string[]) {
        const unique = Array.from(new Set(decisions));
        if (unique.length === 0) return;
        choose(
          projectId,
          ...unique.map((decision): NewChoice => ({
            type: "ask_client",
            decision,
            include: true,
          }))
        );
      },

      routeToCall(decision: string, direct: boolean) {
        choose(projectId, { type: "route_to_call", decision, direct });
      },

      /** Opens a settled point again and puts it on the call sheet. */
      moveToCall(decision: string) {
        choose(
          projectId,
          { type: "set_status", decision, status: "unclear", actor: "freelancer" },
          { type: "route_to_call", decision, direct: true }
        );
      },

      /** Takes back every choice made after this moment about one point. */
      undoSince(known: Set<string>, decision: string) {
        change(projectId, (p) => ({
          ...p,
          choices: withoutNew(p.choices, known, decision),
        }));
      },

      resolveConflict(
        conflict: ConflictRecord,
        resolution: "keep_a" | "keep_b" | "keep_tbc",
        note?: string
      ) {
        const { findingA: a, findingB: b } = conflict;
        choose(projectId, {
          type: "resolve_conflict",
          decision: conflict.decision,
          resolution,
          keepFindingId: resolution === "keep_a" ? a.id : resolution === "keep_b" ? b.id : undefined,
          supersededFindingId:
            resolution === "keep_a" ? b.id : resolution === "keep_b" ? a.id : undefined,
          findingIds: [a.id, b.id],
          note: note?.trim() || undefined,
        });
      },

      removePhrase(findingId: string) {
        choose(projectId, { type: "remove_finding", findingId });
      },

      /** Returns false when the words are not whole words on one line. */
      markPhrase(input: {
        messageId: string;
        line: number;
        quote: string;
        start?: number;
        decision: string;
        reading: AIReading;
      }): boolean {
        const project = workspace.getSnapshot().store.projects.find((p) => p.id === projectId);
        const message = project?.messages.find((m) => m.id === input.messageId);
        if (!message) return false;
        const { stored } = ingestFindingInputs(
          [{ ...input, label: input.quote }],
          message,
          "manual",
          () => makeId("f")
        );
        if (stored.length === 0) return false;
        change(projectId, (p) => ({ ...p, findings: [...p.findings, ...stored] }));
        return true;
      },

      addPoint(title: string, priority: Priority, question: string) {
        change(projectId, (p) => ({
          ...p,
          customDecisions: [
            ...p.customDecisions,
            {
              id: `custom:${makeId("dec")}`,
              title,
              priority,
              question,
              createdAt: new Date().toISOString(),
            },
          ],
        }));
      },

      /** Adds a reply or call notes and says what changed. */
      addReply(text: string, kind: "follow_up" | "call_notes") {
        const find = () =>
          workspace.getSnapshot().store.projects.find((p) => p.id === projectId);
        const project = find();
        if (!project) return { settled: 0, conflicts: 0, found: 0 };
        const before = deriveProject(project).counts;
        const nth = project.messages.filter((m) => m.kind === kind).length + 1;
        const name = kind === "call_notes" ? "Call notes" : "Client's reply";
        const { message, findings } = readMessage(text, kind, nth > 1 ? `${name} ${nth}` : name);
        change(projectId, (p) => ({
          ...p,
          messages: [...p.messages, message],
          findings: [...p.findings, ...findings],
        }));
        const after = deriveProject(find()!).counts;
        return {
          found: findings.length,
          settled: Math.max(0, after.confirmed - before.confirmed),
          conflicts: after.conflicts,
        };
      },

      async createLink(questionDecisions: string[], includeSketches: boolean): Promise<string> {
        const { rawToken, tokenHash, tokenPreview } = await generateSecureToken();
        const now = Date.now();
        change(projectId, (p) => ({
          ...p,
          clientLinks: [
            {
              id: makeId("lnk"),
              tokenPreview,
              tokenHash,
              questionDecisions: questionDecisions.slice(0, 5),
              includeSketches,
              createdAt: new Date(now).toISOString(),
              expiresAt: new Date(now + LINK_DAYS * 86_400_000).toISOString(),
              revokedAt: null,
              submittedAt: null,
            },
            ...p.clientLinks,
          ],
        }));
        return rawToken;
      },

      deleteLink(linkId: string) {
        change(projectId, (p) => ({
          ...p,
          clientLinks: p.clientLinks.map((l) =>
            l.id === linkId ? { ...l, revokedAt: new Date().toISOString() } : l
          ),
        }));
      },

      submitClientAnswers(
        linkId: string,
        answers: ClientAnswer[],
        traits: TraitMap,
        options?: SaveClientOptions
      ) {
        return saveClientAnswers(projectId, linkId, answers, traits, options);
      },

      markTrait(sketchId: string, traitId: string, stance: Stance) {
        choose(projectId, {
          type: "visual_trait_mark",
          sketchId,
          traitId,
          stance,
          actor: "freelancer",
        });
      },

      updateDetails(
        patch: Partial<Pick<Project, "title" | "clientName" | "preparedBy" | "briefSummary">>
      ) {
        change(projectId, (p) => ({ ...p, ...patch }));
      },

      addSection(): string {
        const id = makeId("sec");
        change(projectId, (p) => ({
          ...p,
          briefSections: [...(p.briefSections ?? []), { id, heading: "", body: "" }],
        }));
        return id;
      },

      updateSection(id: string, patch: Partial<Pick<BriefSection, "heading" | "body">>) {
        change(projectId, (p) => ({
          ...p,
          briefSections: p.briefSections?.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        }));
      },

      /** Appends non-duplicate plain-text notes under a "Remarks" section on the Brief. */
      addRemarks(lines: string[]) {
        const cleanLines = lines.map((l) => l.trim()).filter(Boolean);
        if (cleanLines.length === 0) return;
        const esc = (s: string) =>
          s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        change(projectId, (p) => {
          const sections = [...(p.briefSections ?? [])];
          const idx = sections.findIndex(
            (s) => s.heading.trim().toLowerCase() === "remarks"
          );
          const htmlToAdd = cleanLines.map((l) => `<p>${esc(l)}</p>`).join("");
          if (idx >= 0) {
            const existing = sections[idx];
            const fresh = cleanLines.filter(
              (l) => !existing.body.toLowerCase().includes(esc(l).toLowerCase())
            );
            if (fresh.length === 0) return p;
            sections[idx] = {
              ...existing,
              heading: "Remarks",
              body: `${existing.body}${fresh.map((l) => `<p>${esc(l)}</p>`).join("")}`,
            };
          } else {
            sections.push({
              id: makeId("sec"),
              heading: "Remarks",
              body: htmlToAdd,
            });
          }
          return { ...p, briefSections: sections };
        });
      },

      /** Returns a function that puts the section back where it was. */
      deleteSection(id: string): () => void {
        const sections =
          workspace.getSnapshot().store.projects.find((p) => p.id === projectId)
            ?.briefSections ?? [];
        const index = sections.findIndex((s) => s.id === id);
        change(projectId, (p) => ({
          ...p,
          briefSections: p.briefSections?.filter((s) => s.id !== id),
        }));
        return () =>
          change(projectId, (p) => {
            const list = [...(p.briefSections ?? [])];
            if (index >= 0) list.splice(index, 0, sections[index]);
            return { ...p, briefSections: list };
          });
      },

      tick(itemId: string, checked: boolean) {
        choose(projectId, { type: "toggle_checklist", itemId, checked });
      },

      addTask(label: string) {
        choose(projectId, { type: "add_checklist_item", itemId: makeId("chk"), label });
      },
    }),
    [projectId]
  );
}

export type ProjectActions = ReturnType<typeof useProjectActions>;
