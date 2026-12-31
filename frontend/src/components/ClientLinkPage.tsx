"use client";

import { Check } from "lucide-react";
import { ReactNode, useCallback, useEffect, useState } from "react";
import { linkApi } from "@/lib/api";
import { clearTabData } from "@/lib/drafts";
import { hashToken } from "@/lib/storage";
import { ClientAnswer, OpenedLink } from "@/lib/wire";
import { ClientPortal } from "./ClientPortal";
import { CopyButton, StepHeading, WaitLines } from "./ui";

type State =
  | { status: "loading" | "closed" | "answered" | "offline" }
  | { status: "done"; callRequested: boolean }
  | { status: "failed"; answers: ClientAnswer[]; open: OpenedLink; draftId: string }
  | { status: "ready"; open: OpenedLink; draftId: string };

/** The secret sits after "#", a part that browsers never send to a server. */
const tokenInAddress = () => window.location.hash.slice(1);

async function openLink(token: string): Promise<State> {
  if (!/^[0-9a-f]{48}$/.test(token)) return { status: "closed" };
  try {
    const found = await linkApi.open(token);
    if (found.state !== "open") return { status: found.state };
    return { status: "ready", open: found, draftId: (await hashToken(token)).slice(0, 16) };
  } catch {
    return { status: "offline" };
  }
}

export function ClientLinkPage() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    const token = tokenInAddress();
    const next = await openLink(token);
    // The address may have changed while the first link was still opening.
    if (token === tokenInAddress()) setState(next);
  }, []);

  useEffect(() => {
    const start = setTimeout(load, 0);
    window.addEventListener("hashchange", load);
    return () => {
      clearTimeout(start);
      window.removeEventListener("hashchange", load);
    };
  }, [load]);

  if (state.status === "loading") {
    return (
      <div className="mx-auto max-w-[48rem]">
        <p role="status" className="mb-6 text-soft">
          Opening your questions…
        </p>
        <WaitLines widths={["100%"]} className="h-1.5" />
        <div className="mt-8">
          <WaitLines widths={["82%", "56%"]} className="h-8" />
        </div>
        <div className="mt-8">
          <WaitLines widths={["100%", "100%", "100%"]} className="h-16" />
        </div>
      </div>
    );
  }

  if (state.status === "offline") {
    return (
      <Notice title="Your questions could not be opened">
        Check your connection and try again.
        <span className="mt-5 block">
          <button
            type="button"
            className="btn btn-main"
            onClick={() => {
              setState({ status: "loading" });
              void load();
            }}
          >
            Try again
          </button>
        </span>
      </Notice>
    );
  }

  if (state.status === "closed") {
    return (
      <Notice title="This link does not work any more">
        It may have expired or been withdrawn. Please ask the person who sent it for a new one.
      </Notice>
    );
  }

  if (state.status === "answered") {
    return (
      <Notice title="Your answers were already sent" done>
        To change something, message the person who sent you this link.
      </Notice>
    );
  }

  if (state.status === "done") {
    return (
      <Notice
        title={
          state.callRequested
            ? "Sent. We’ll cover the rest on a quick call"
            : "Thank you, your answers were sent"
        }
        done
      >
        You can close this page now.
      </Notice>
    );
  }

  if (state.status === "failed") {
    return (
      <Notice title="Your answers could not be sent">
        They are still here. Check your connection and try again, or copy them and send them in
        your chat.
        <span className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            className="btn btn-main"
            onClick={() => setState({ status: "ready", open: state.open, draftId: state.draftId })}
          >
            Try again
          </button>
          {state.answers.length > 0 && (
            <CopyButton
              label="Copy my answers"
              className="btn btn-second"
              getText={() => state.answers.map((a) => a.text).join("\n")}
            />
          )}
        </span>
      </Notice>
    );
  }

  if (state.status !== "ready") return null;

  const { open, draftId } = state;
  return (
    <ClientPortal
      key={draftId}
      linkId={draftId}
      projectTitle={open.title}
      questions={open.questions}
      sketchIds={open.sketchIds}
      onSubmit={async (answers, callRequested) => {
        try {
          const { state: result } = await linkApi.answer(tokenInAddress(), answers, callRequested);
          clearTabData(draftId);
          setState(result === "saved" ? { status: "done", callRequested } : { status: result });
        } catch {
          setState({ status: "failed", answers, open, draftId });
        }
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
