import { WorkspaceStore } from "./schema";
import { EMPTY_STORE, parseWorkspace } from "./storage";

export const STORAGE_KEY = "briefready.workspace.v1";
export const DAMAGED_KEY = "briefready.damaged.v1";

export interface WorkspaceSnapshot {
  /** False while the page is still being prepared by the server. */
  ready: boolean;
  store: WorkspaceStore;
  /** The unreadable saved text, kept until its owner is done with it. */
  damagedRaw: string | null;
  /** The browser refused to save, for example because its storage is full. */
  saveFailed: boolean;
}

const SERVER_SNAPSHOT: WorkspaceSnapshot = {
  ready: false,
  store: EMPTY_STORE,
  damagedRaw: null,
  saveFailed: false,
};

let snapshot: WorkspaceSnapshot | null = null;
/** The saved text the snapshot came from, to notice changes by other tabs. */
let lastRaw: string | null = null;
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): boolean {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function load(): WorkspaceSnapshot {
  const raw = read(STORAGE_KEY);
  const { store, damaged } = parseWorkspace(raw);
  let damagedRaw = read(DAMAGED_KEY);
  if (damaged && raw) {
    const kept = damagedRaw ? `${damagedRaw}\n\n${raw}` : raw;
    // Move the unreadable text aside before anything can overwrite it.
    if (write(DAMAGED_KEY, kept)) write(STORAGE_KEY, JSON.stringify(store));
    damagedRaw = kept;
  }
  lastRaw = read(STORAGE_KEY);
  return { ready: true, store, damagedRaw, saveFailed: false };
}

/** What another tab saved, while this tab keeps the project it has open. */
function reload(): WorkspaceSnapshot {
  const mine = snapshot;
  const next = load();
  if (!mine) return next;
  let { store } = next;
  if (mine.saveFailed) {
    // This tab holds work that could not be saved. Keep the newer of each.
    const theirs = new Map(store.projects.map((p) => [p.id, p]));
    const newer = mine.store.projects.filter((p) => (theirs.get(p.id)?.updatedAt ?? "") < p.updatedAt);
    const ids = new Set(newer.map((p) => p.id));
    store = { ...store, projects: [...newer, ...store.projects.filter((p) => !ids.has(p.id))] };
    const raw = JSON.stringify(store);
    const saved = write(STORAGE_KEY, raw);
    if (saved) lastRaw = raw;
    next.saveFailed = !saved;
  }
  const open = mine.store.activeProjectId;
  const stillThere = open === null || store.projects.some((p) => p.id === open);
  return { ...next, store: stillThere ? { ...store, activeProjectId: open } : store };
}

function emit(next: WorkspaceSnapshot) {
  snapshot = next;
  listeners.forEach((l) => l());
}

function onStorage(e: StorageEvent) {
  // The client page can be open in another tab; its answers must not be lost.
  if (e.key === null || e.key === STORAGE_KEY || e.key === DAMAGED_KEY) emit(reload());
}

export const workspace = {
  subscribe(listener: () => void): () => void {
    if (listeners.size === 0) window.addEventListener("storage", onStorage);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("storage", onStorage);
    };
  },

  getSnapshot(): WorkspaceSnapshot {
    snapshot ??= load();
    return snapshot;
  },

  getServerSnapshot(): WorkspaceSnapshot {
    return SERVER_SNAPSHOT;
  },

  update(change: (store: WorkspaceStore) => WorkspaceStore): void {
    let current = workspace.getSnapshot();
    if (read(STORAGE_KEY) !== lastRaw) current = reload();
    const store = change(current.store);
    const raw = JSON.stringify(store);
    // If the damaged text could not be moved aside, never write over it.
    const blocked = current.damagedRaw !== null && read(DAMAGED_KEY) === null;
    const saved = !blocked && write(STORAGE_KEY, raw);
    if (saved) lastRaw = raw;
    emit({ ...current, store, saveFailed: !saved });
  },

  dismissDamaged(): void {
    const current = workspace.getSnapshot();
    write(DAMAGED_KEY, null);
    const raw = JSON.stringify(current.store);
    const saved = write(STORAGE_KEY, raw);
    if (saved) lastRaw = raw;
    emit({ ...current, damagedRaw: null, saveFailed: !saved });
  },

  /** For tests only: forget everything held in memory. */
  reset(): void {
    snapshot = null;
    lastRaw = null;
  },
};
