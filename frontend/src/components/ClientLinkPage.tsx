"use client";

import { Check } from "lucide-react";
import { useParams } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { deriveProject } from "@/lib/derive";
import { ClientLink, Project } from "@/lib/schema";
import { hashToken } from "@/lib/storage";
import { workspace } from "@/lib/workspace";
import { ClientPortal, clientQuestions } from "./ClientPortal";
import { saveClientAnswers } from "./useProjectActions";
import { CopyButton, StepHeading } from "./ui";

type State =
  | { status: "loading" }
  | { status: "closed" }
  | { status: "done"; callRequested?: boolean }
  | { status: "failed"; answers: string }
  | { status: "ready"; project: Project; link: ClientLink };

async function findLink(token: string): Promise<State> {
  const hash = await hashToken(token);
  for (const project of workspace.getSnapshot().store.projects) {
    const link = project.clientLinks.find((l) => !l.revokedAt && l.tokenHash === hash);
    if (!link) continue;
    if (new Date(link.expiresAt).getTime() < Date.now()) break;
    return { status: "ready", project, link };
  }
  return { status: "closed" };
}

export function ClientLinkPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let current = true;
    findLink(token)
      .catch((): State => ({ status: "closed" }))
      .then((s) => {
        if (current) setState(s);
      });
    return () => {
      current = false;
    };
  }, [token]);

  if (state.status === "loading") {
    return <p className="mx-auto max-w-[44rem] text-soft">Opening your questions…</p>;
  }

  if (state.status === "closed") {
    return (
      <Notice title="This link does not work any more">
        It may have expired or been withdrawn. Please ask the person who sent it for a new one.
      </Notice>
    );
  }

  if (state.status === "done") {
    return (
      <Notice
        title={
          state.callRequested
            ? "Saved — we’ll cover the rest on a quick call"
            : "Thank you, your answers are saved"
        }
        done
      >
        {state.callRequested
          ? "Your answers are saved and the skipped questions have been moved to the call sheet. You can close this page now."
          : "You can close this page now."}
      </Notice>
    );
  }

  if (state.status === "failed") {
    return (
      <Notice title="Your answers could not be saved">
        This browser does not keep them. Copy your answers and send them in your chat instead.
        <span className="mt-5 block">
          <CopyButton label="Copy my answers" getText={() => state.answers} />
        </span>
      </Notice>
    );
  }

  const { project, link } = state;
  return (
    <ClientPortal
      projectTitle={project.title}
      questions={clientQuestions(deriveProject(project), link.questionDecisions)}
      includeSketches={link.includeSketches}
      onSubmit={(answers, traits, options) => {
        saveClientAnswers(project.id, link.id, answers, traits, options);
        setState(
          workspace.getSnapshot().saveFailed
            ? { status: "failed", answers: answers.map((a) => a.text).join("\n") }
            : { status: "done", callRequested: options?.requestCall }
        );
      }}
    />
  );
}

function Notice({
  title,
  children,
  done = false,
}: {
  title: string;
  children: ReactNode;
  done?: boolean;
}) {
  return (
    <div className="enter mx-auto max-w-[44rem] rounded-xl bg-panel p-7">
      {done && (
        <span className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-accent text-on-accent">
          <Check size={26} strokeWidth={3} aria-hidden="true" />
        </span>
      )}
      <StepHeading>{title}</StepHeading>
      <div className="mt-2 text-soft">{children}</div>
    </div>
  );
}
