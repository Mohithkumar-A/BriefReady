import { Project, WorkspaceStore, WorkspaceStoreSchema } from "./schema";

const STORAGE_KEY = "briefready.workspace.v1";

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

export function loadWorkspace(): {
  store: WorkspaceStore;
  corruptedRaw: string | null;
} {
  if (typeof window === "undefined") {
    return {
      store: { version: 1, activeProjectId: null, projects: [] },
      corruptedRaw: null,
    };
  }
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return {
      store: { version: 1, activeProjectId: null, projects: [] },
      corruptedRaw: null,
    };
  }
  try {
    const parsed = JSON.parse(raw);
    const result = WorkspaceStoreSchema.safeParse(parsed);
    if (!result.success) {
      return {
        store: { version: 1, activeProjectId: null, projects: [] },
        corruptedRaw: raw,
      };
    }
    return { store: result.data, corruptedRaw: null };
  } catch {
    return {
      store: { version: 1, activeProjectId: null, projects: [] },
      corruptedRaw: raw,
    };
  }
}

export function saveWorkspace(store: WorkspaceStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Quota exceeded or disabled storage — keep working in memory
  }
}

export async function generateSecureToken(): Promise<{
  rawToken: string;
  tokenHash: string;
  tokenPreview: string;
}> {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const rawToken = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    ""
  );
  let tokenHash = rawToken.slice(0, 16);
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rawToken)
    );
    tokenHash = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0")
    ).join("");
  }
  return {
    rawToken,
    tokenHash,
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
