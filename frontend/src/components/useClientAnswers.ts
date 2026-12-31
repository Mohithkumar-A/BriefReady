"use client";

import { useEffect } from "react";
import { linkApi } from "@/lib/api";
import { Project } from "@/lib/schema";
import { applyClientAnswers } from "./useProjectActions";

const gone = new Set<string>();
const OFTEN = 15_000;
const SELDOM = 60_000;
const OFTEN_FOR = 10 * 60_000;

/**
 * Brings in what clients answered through a link. It looks when a project or
 * this window is opened, and keeps looking while the Ask screen is in view.
 */
export function useClientAnswers(project: Project, watching: boolean, say: (text: string) => void) {
  const waiting = project.clientLinks
    .filter((l) => l.ownerKey && !l.submittedAt && !l.revokedAt)
    .map((l) => `${l.id} ${l.ownerKey}`)
    .join("\n");
  const projectId = project.id;

  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let busy = false;

    async function look() {
      if (busy || stopped) return;
      busy = true;
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        for (const entry of waiting.split("\n")) {
          const [linkId, key] = entry.split(" ");
          // Erased from the server: there is nothing left to look for.
          if (gone.has(key)) continue;
          try {
            const results = await linkApi.results(key);
            if (results.state === "gone") gone.add(key);
            if (results.state === "answered" && applyClientAnswers(projectId, linkId, results)) {
              say("Your client sent their answers");
            }
          } catch {
            // No connection just now. The next look tries again.
          }
        }
      }
      busy = false;
      if (!stopped && watching) {
        timer = setTimeout(look, Date.now() - started < OFTEN_FOR ? OFTEN : SELDOM);
      }
    }

    void look();
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [waiting, watching, projectId, say]);
}
