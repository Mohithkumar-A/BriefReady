"use client";

import { useEffect, useState } from "react";

/**
 * Typing that is not saved yet. It is kept for this tab only, so that opening
 * another step or reloading the page does not lose it.
 */
const PREFIX = "briefready.draft.";

export function readDraft<T>(key: string, fallback: T): T {
  try {
    const raw = window.sessionStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeDraft(key: string, value: unknown): void {
  const empty =
    value === null ||
    value === "" ||
    (typeof value === "object" && Object.keys(value as object).length === 0);
  try {
    if (empty) window.sessionStorage.removeItem(PREFIX + key);
    else window.sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Without tab storage the text simply lives as long as the screen does.
  }
}

export function useDraft<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => readDraft(key, initial));
  useEffect(() => writeDraft(key, value), [key, value]);
  return [value, setValue] as const;
}

/** Removes everything this tab holds for a project. The result puts it back. */
export function clearTabData(projectId: string): () => void {
  const kept: Array<[string, string]> = [];
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (!key.startsWith("briefready.") || !key.includes(projectId)) continue;
      kept.push([key, window.sessionStorage.getItem(key) ?? ""]);
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Nothing was kept, so there is nothing to clear.
  }
  return () => {
    try {
      kept.forEach(([key, value]) => window.sessionStorage.setItem(key, value));
    } catch {
      // The project itself is restored either way.
    }
  };
}
