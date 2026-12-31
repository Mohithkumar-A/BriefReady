"use client";

import { useMemo } from "react";
import { linkApi, Reading, readText, SecondReading } from "@/lib/api";
import { deriveProject } from "@/lib/derive";
import { readMessage, withoutNew } from "@/lib/project";
import { ingestFindingInputs } from "@/lib/rules";
import {
  AIReading,
  BriefSection,
  Choice,
  ConflictRecord,
  Priority,
  Project,
  StoredFinding,
} from "@/lib/schema";
import { generateSecureToken, makeId } from "@/lib/storage";
import { ClientQuestion, LinkResults } from "@/lib/wire";
import { workspace } from "@/lib/workspace";

type NewChoice = Choice extends infer C
  ? C extends Choice
    ? Omit<C, "id" | "createdAt">
    : never
  : never;

export type Stance = "like" | "dislike" | "neutral";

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

/**
 * Adds phrases found later to a message. They carry the message's own time, so
 * an answer given in the meantime still stands. Null when the project is gone.
 */
export function addFindings(
  projectId: string,
  messageId: string,
  { added, doubted }: SecondReading
): number | null {
  const message = workspace
    .getSnapshot()
    .store.projects.find((p) => p.id === projectId)
    ?.messages.find((m) => m.id === messageId);
  if (!message) return null;
  const { stored } = ingestFindingInputs(added, message, "ai", () => makeId("f"), message.createdAt);
  const isDoubted = (f: StoredFinding) =>
    f.messageId === messageId &&
    doubted.some((x) => x.line === f.line && x.start === f.startOffset && x.decision === f.decision);
  change(projectId, (p) => ({
    ...p,
    messages: p.messages.map((m) => (m.id === messageId ? { ...m, analyzedMode: "api" } : m)),
    findings: [
      ...p.findings.map((f) => (isDoubted(f) ? { ...f, reading: "vague" as const } : f)),
      ...stored,
    ],
  }));
  return stored.length;
}

/**
 * Puts a client's answers into the project, once. Questions they skipped go to
 * the call sheet when they asked for a call. False when there is nothing to do.
 */
export function applyClientAnswers(
  projectId: string,
  linkId: string,
  results: Pick<LinkResults, "answers" | "callRequested" | "submittedAt">
): boolean {
  let applied = false;
  workspace.update((store) => {
    const project = store.projects.find((p) => p.id === projectId);
    const link = project?.clientLinks.find((l) => l.id === linkId);
    // Another tab may have brought them in already.
    if (!project || !link || link.submittedAt || link.revokedAt) return store;
    applied = true;
    const { answers } = results;
    const asked = [
      ...link.questionDecisions.flatMap((id) => [id, link.joined?.[id] ?? []].flat()),
      ...(link.includeSketches ? ["look_and_feel"] : []),
    ];
    const given = new Set(answers.map((a) => a.decision));
    const skipped = results.callRequested ? asked.filter((d) => !given.has(d)) : [];
    const next: Project = {
      ...project,
      choices: [
        ...project.choices,
        ...stamped([
          ...answers.map((a): NewChoice => ({
            type: "client_confirm_answer",
            decision: a.decision,
            answerText: a.text,
          })),
          ...skipped.map((decision): NewChoice => ({
            type: "route_to_call",
            decision,
            direct: true,
          })),
        ]),
      ],
      clientLinks: project.clientLinks.map((l) =>
        l.id === linkId
          ? {
              ...l,
              submittedAt: results.submittedAt,
              ...(results.callRequested
                ? {
                    clientNote:
                      given.size === 0
                        ? "Client skipped the questions and requested a call."
                        : "Client requested a call for the remaining questions.",
                  }
                : {}),
            }
          : l
      ),
      updatedAt: new Date().toISOString(),
    };
    return { ...store, projects: store.projects.map((p) => (p.id === projectId ? next : p)) };
  });
  return applied;
}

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
      /** Reads text with this project's own topics included. */
      read(text: string): Promise<Reading> {
        const project = workspace.getSnapshot().store.projects.find((p) => p.id === projectId);
        const topics = (project?.customDecisions ?? []).map((d) => ({ id: d.id, title: d.title }));
        return readText(text, topics.slice(0, 30));
      },

      addReply(text: string, kind: "follow_up" | "call_notes", reading: Reading) {
        const find = () =>
          workspace.getSnapshot().store.projects.find((p) => p.id === projectId);
        const project = find();
        if (!project) return { settled: 0, conflicts: 0, found: 0 };
        const before = deriveProject(project).counts;
        const nth = project.messages.filter((m) => m.kind === kind).length + 1;
        const name = kind === "call_notes" ? "Call notes" : "Client's reply";
        const { message, findings } = readMessage(
          text,
          kind,
          nth > 1 ? `${name} ${nth}` : name,
          false,
          reading
        );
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

      /** Saves the link on the server. Returns the secret for its address. */
      async createLink(questions: ClientQuestion[], sketchIds: string[]): Promise<string> {
        const client = await generateSecureToken();
        const owner = await generateSecureToken();
        const project = workspace.getSnapshot().store.projects.find((p) => p.id === projectId);
        if (!project) throw new Error("The project is gone");
        const { expiresAt } = await linkApi.create({
          clientHash: client.tokenHash,
          ownerHash: owner.tokenHash,
          title: project.title.trim().slice(0, 200) || "Your project",
          questions,
          sketchIds,
        });
        change(projectId, (p) => ({
          ...p,
          clientLinks: [
            {
              id: makeId("lnk"),
              tokenPreview: client.tokenPreview,
              tokenHash: client.tokenHash,
              ownerKey: owner.rawToken,
              questionDecisions: questions.map((q) => q.decision),
              includeSketches: sketchIds.length > 0,
              joined: Object.fromEntries(
                questions.flatMap((q) => (q.also ? [[q.decision, q.also.id]] : []))
              ),
              createdAt: new Date().toISOString(),
              expiresAt,
              revokedAt: null,
              submittedAt: null,
            },
            ...p.clientLinks,
          ],
        }));
        return client.rawToken;
      },

      /** False when the server could not be reached, so the link still works. */
      async deleteLink(linkId: string): Promise<boolean> {
        const project = workspace.getSnapshot().store.projects.find((p) => p.id === projectId);
        const key = project?.clientLinks.find((l) => l.id === linkId)?.ownerKey;
        try {
          if (key) {
            // Answers sent a moment ago are brought in before they are erased.
            const last = await linkApi.results(key);
            if (last.state === "answered") applyClientAnswers(projectId, linkId, last);
            await linkApi.delete(key);
          }
        } catch {
          return false;
        }
        change(projectId, (p) => ({
          ...p,
          clientLinks: p.clientLinks.map((l) =>
            l.id === linkId ? { ...l, revokedAt: new Date().toISOString() } : l
          ),
        }));
        return true;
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
        patch: Partial<Pick<Project, "title" | "clientName" | "preparedBy" | "briefSummary" | "paperStyle">>
      ) {
        change(projectId, (p) => ({ ...p, ...patch }));
      },

      /** Keeps how a line looks. Empty means plain. */
      formatLine(decision: string, html: string) {
        change(projectId, (p) => {
          const lineFormats = { ...p.lineFormats };
          if (html) lineFormats[decision] = html;
          else delete lineFormats[decision];
          return { ...p, lineFormats };
        });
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
