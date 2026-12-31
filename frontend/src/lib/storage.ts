import { sanitizeHtml } from "./html";
import {
  Project,
  ProjectSchema,
  WorkspaceStore,
  WorkspaceStoreSchema,
} from "./schema";

export function makeId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyProject(
  title = "Untitled request",
  isDesignWork = true
): Project {
  const now = new Date().toISOString();
  return {
    id: makeId("proj"),
    title,
    isDesignWork,
    isSample: false,
    messages: [],
    findings: [],
    choices: [],
    customDecisions: [],
    clientLinks: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const EMPTY_STORE: WorkspaceStore = {
  version: 1,
  activeProjectId: null,
  projects: [],
};

export interface ParsedWorkspace {
  store: WorkspaceStore;
  /** True when some or all of the saved text could not be read. */
  damaged: boolean;
}

/** Reads saved text, keeping every project that is still intact. */
export function parseWorkspace(raw: string | null): ParsedWorkspace {
  if (!raw) return { store: EMPTY_STORE, damaged: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { store: EMPTY_STORE, damaged: true };
  }
  const whole = WorkspaceStoreSchema.safeParse(parsed);
  if (whole.success) return { store: whole.data, damaged: false };

  const box = parsed as { version?: unknown; projects?: unknown; activeProjectId?: unknown };
  if (!box || box.version !== 1 || !Array.isArray(box.projects)) {
    return { store: EMPTY_STORE, damaged: true };
  }
  const projects = box.projects.flatMap((p) => {
    const one = ProjectSchema.safeParse(p);
    return one.success ? [one.data] : [];
  });
  const active = projects.find((p) => p.id === box.activeProjectId);
  return {
    store: { version: 1, activeProjectId: active?.id ?? null, projects },
    damaged: true,
  };
}

/**
 * Adds the projects of an opened file to the ones already here. Nothing is
 * replaced: when a different version of the same project exists, both stay.
 */
export function mergeImported(
  current: WorkspaceStore,
  imported: WorkspaceStore
): { store: WorkspaceStore; added: number } {
  const projects = [...current.projects];
  let firstId: string | null = null;
  let added = 0;
  for (const incoming of imported.projects) {
    const clean: Project = {
      ...incoming,
      briefSummary: incoming.briefSummary && sanitizeHtml(incoming.briefSummary),
      lineFormats:
        incoming.lineFormats &&
        Object.fromEntries(Object.entries(incoming.lineFormats).map(([id, html]) => [id, sanitizeHtml(html)])),
      briefSections: incoming.briefSections?.map((s) => ({
        ...s,
        body: sanitizeHtml(s.body),
      })),
    };
    const twin = projects.find((p) => p.id === clean.id);
    if (twin && twin.updatedAt === clean.updatedAt) {
      firstId ??= twin.id;
      continue;
    }
    const next = twin
      ? {
          ...clean,
          id: makeId("proj"),
          title: `${clean.title} (opened copy)`,
          // The links stay with the original: deleting a copy must not close them.
          clientLinks: clean.clientLinks.map((l) => ({ ...l, ownerKey: undefined })),
        }
      : clean;
    projects.unshift(next);
    firstId ??= next.id;
    added++;
  }
  return {
    store: { version: 1, activeProjectId: firstId ?? current.activeProjectId, projects },
    added,
  };
}

/** Only this fingerprint of a client link is saved, never the link itself. */
export async function hashToken(rawToken: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(rawToken)
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export async function generateSecureToken(): Promise<{
  rawToken: string;
  tokenHash: string;
  tokenPreview: string;
}> {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const rawToken = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    ""
  );
  return {
    rawToken,
    tokenHash: await hashToken(rawToken),
    tokenPreview: `${rawToken.slice(0, 6)}...${rawToken.slice(-4)}`,
  };
}

export function downloadTextFile(
  filename: string,
  content: string,
  mime = "application/json"
): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
