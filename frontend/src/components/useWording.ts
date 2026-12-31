"use client";

import { useEffect } from "react";
import { rewordQuestions } from "@/lib/api";
import { useDraft } from "@/lib/drafts";
import { Rewordable } from "@/lib/wire";

interface Saved {
  for?: string;
  words?: Record<string, string>;
}

/**
 * Friendlier words for the client's questions. The prepared ones show at once
 * and are replaced when the AI's arrive. They are asked for once per set of
 * questions and kept for this tab, and the original words are one tap away.
 */
export function useWording(projectId: string, questions: Rewordable[], on: boolean) {
  const [saved, setSaved] = useDraft<Saved>(`${projectId}.words`, {});
  const [original, setOriginal] = useDraft(`${projectId}.originalWords`, false);
  const wanted = JSON.stringify(questions);

  useEffect(() => {
    if (!on || wanted === "[]" || saved.for === wanted) return;
    let current = true;
    void rewordQuestions(JSON.parse(wanted) as Rewordable[]).then((words) => {
      if (current && Object.keys(words).length > 0) setSaved({ for: wanted, words });
    });
    return () => {
      current = false;
    };
  }, [on, wanted, saved.for, setSaved]);

  const words = saved.for === wanted ? saved.words ?? {} : {};
  return {
    ready: Object.keys(words).length > 0,
    original,
    setOriginal,
    wordsFor: (decision: string, prepared: string) =>
      original ? prepared : words[decision] ?? prepared,
  };
}
