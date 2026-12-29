"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { ClientPortal } from "@/components/ClientPortal";
import { deriveProject } from "@/lib/derive";
import { ClientLink, Project } from "@/lib/schema";
import { loadWorkspace, makeId, saveWorkspace } from "@/lib/storage";

function ClientLinkContent() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "not_found" }
    | { status: "done" }
    | { status: "ready"; project: Project; link: ClientLink }
  >({ status: "loading" });

  useEffect(() => {
    async function resolveToken() {
      const { store } = loadWorkspace();
      let tokenHash = token.slice(0, 16);
      if (typeof crypto !== "undefined" && crypto.subtle) {
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(token)
        );
        tokenHash = Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, "0")
        ).join("");
      }

      for (const p of store.projects) {
        const found = p.clientLinks.find(
          (l) => !l.revokedAt && l.tokenHash === tokenHash
        );
        if (found) {
          const expired = new Date(found.expiresAt).getTime() < Date.now();
          if (expired) {
            setState({ status: "not_found" });
            return;
          }
          setState({ status: "ready", project: p, link: found });
          return;
        }
      }
      setState({ status: "not_found" });
    }
    resolveToken();
  }, [token]);

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8">
      <div className="mx-auto mb-6 flex max-w-[760px] items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--text)]"
        >
          <BrandMark className="h-[18px] w-[18px]" />
          BriefReady
        </Link>
        <span className="text-xs text-[var(--text-dim)]">Private client link</span>
      </div>

      {state.status === "loading" && (
        <div className="mx-auto h-52 max-w-[760px] rounded-[16px] border border-[var(--border)] bg-[var(--bg-panel)]" />
      )}

      {state.status === "not_found" && (
        <div className="mx-auto max-w-[540px] rounded-[14px] border border-[var(--border)] bg-[var(--bg-panel)] p-7 text-center">
          <h1 className="text-[18px] font-semibold text-[var(--text)]">
            This link isn&apos;t active
          </h1>
          <p className="mt-2 text-[13.5px] text-[var(--text-sec)]">
            It may have expired, been deleted, or been opened on a different browser while BriefReady is running in local preview mode.
          </p>
          <Link
            href="/"
            className="br-press br-btn-primary mt-5 inline-flex items-center rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a]"
          >
            Open BriefReady workspace
          </Link>
        </div>
      )}

      {state.status === "done" && (
        <div className="mx-auto max-w-[540px] rounded-[14px] border border-[var(--ok-border)] bg-[var(--ok-bg)] p-7 text-center">
          <h1 className="text-[18px] font-semibold text-[var(--text)]">
            Answers saved
          </h1>
          <p className="mt-2 text-[13.5px] text-[var(--text-soft)]">
            Thank you — your confirmed answers and marked visual traits are now attached to the project brief.
          </p>
          <Link
            href="/"
            className="br-press br-btn-subtle mt-5 inline-flex items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--text)]"
          >
            Return to workspace
          </Link>
        </div>
      )}

      {state.status === "ready" && (() => {
        const derived = deriveProject(state.project);
        const questions = state.link.questionDecisions
          .map((id) => derived.decisions.find((d) => d.id === id))
          .filter((d): d is NonNullable<typeof d> => Boolean(d))
          .map((d) => ({
            decision: d.id,
            title: d.title,
            question:
              derived.topQuestions.find((q) => q.decision === d.id)?.question ??
              d.preparedQuestion,
          }));
        return (
          <ClientPortal
            projectTitle={state.project.title}
            questions={questions}
            includeSketches={state.link.includeSketches}
            onSubmit={(answers, traits) => {
              const { store } = loadWorkspace();
              const now = new Date().toISOString();
              const updated = {
                ...store,
                projects: store.projects.map((p) => {
                  if (p.id !== state.project.id) return p;
                  const choices = [...p.choices];
                  for (const a of answers) {
                    choices.push({
                      id: makeId("ch"),
                      type: "client_confirm_answer",
                      decision: a.decision,
                      answerText: a.text,
                      createdAt: now,
                    });
                  }
                  for (const [sketchId, map] of Object.entries(traits)) {
                    for (const [traitId, stance] of Object.entries(map)) {
                      choices.push({
                        id: makeId("ch"),
                        type: "visual_trait_mark",
                        sketchId,
                        traitId,
                        stance,
                        actor: "client",
                        createdAt: now,
                      });
                    }
                  }
                  return {
                    ...p,
                    choices,
                    updatedAt: now,
                    clientLinks: p.clientLinks.map((l) =>
                      l.id === state.link.id ? { ...l, submittedAt: now } : l
                    ),
                  };
                }),
              };
              saveWorkspace(updated);
              setState({ status: "done" });
            }}
          />
        );
      })()}
    </div>
  );
}

export default function ClientLinkPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--bg)] px-4 py-8">
          <div className="mx-auto h-52 max-w-[760px] rounded-[16px] border border-[var(--border)] bg-[var(--bg-panel)]" />
        </div>
      }
    >
      <ClientLinkContent />
    </Suspense>
  );
}
