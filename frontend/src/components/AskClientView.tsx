"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Link2,
  Phone,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AskPlan, MAX_QUESTIONS, planAsk, Question, TalkReason } from "@/lib/ask-plan";
import { formatQuestionsForClient } from "@/lib/format";
import { detectSensitiveData } from "@/lib/rules";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import { ConflictRecord, DerivedProject, Project } from "@/lib/schema";
import { CallSheet } from "./CallSheet";
import { ClientPortal, clientQuestions } from "./ClientPortal";
import { ProjectActions } from "./useProjectActions";
import { CopyButton, StepHeading } from "./ui";

type Stage = "send" | "reply" | "call";
const ORDER: Record<Stage, number> = { send: 0, reply: 1, call: 2 };

/** How things stood before the last reply, so the result can say what changed. */
interface Round {
  from: "link" | "reply" | "call";
  confirmed: number;
  foundNothing: boolean;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Easy questions and pictures go first, then the reply is checked, and only
 * what is still open moves to a call.
 */
export function AskClientView({
  project,
  derived,
  actions,
  onCheck,
  onBrief,
  say,
}: {
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  onCheck: () => void;
  onBrief: () => void;
  say: (text: string) => void;
}) {
  const plan = useMemo(() => planAsk(project, derived), [project, derived]);
  const open = derived.openQuestions.length;
  const canSend = plan.easy.length > 0 || plan.pictures;

  const [stage, setStage] = useState<Stage>(() => {
    if (open === 0 || plan.replied || !canSend) return "call";
    return plan.linkAnswered ? "reply" : "send";
  });
  const [forward, setForward] = useState(true);
  const [sent, setSent] = useState(
    () => plan.replied || project.clientLinks.some((l) => !l.revokedAt)
  );
  const [url, setUrl] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  function go(next: Stage) {
    setForward(ORDER[next] >= ORDER[stage]);
    moved.current = true;
    setStage(next);
  }
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    stageRef.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [stage]);

  function addReply(text: string, from: "reply" | "call") {
    const confirmed = derived.counts.confirmed;
    const { found } = actions.addReply(text, from === "call" ? "call_notes" : "follow_up");
    setRound({ from, confirmed, foundNothing: found === 0 });
    setSent(true);
    go("call");
    window.scrollTo({ top: 0 });
  }

  const preview = project.clientLinks.find((l) => l.id === previewId && !l.revokedAt);
  if (preview) {
    return (
      <div className="px-4 pt-6 pb-16 sm:px-6">
        <div className="mx-auto mb-5 flex max-w-[44rem] flex-wrap items-center justify-between gap-3 rounded-2xl bg-ask-bg px-5 py-3">
          <p>This is what your client sees. Your notes and their message stay hidden.</p>
          <button type="button" className="btn btn-second" onClick={() => setPreviewId(null)}>
            Close the preview
          </button>
        </div>
        <ClientPortal
          projectTitle={project.title}
          questions={clientQuestions(derived, preview.questionDecisions)}
          includeSketches={preview.includeSketches}
          onSubmit={(answers, traits) => {
            setRound({ from: "link", confirmed: derived.counts.confirmed, foundNothing: false });
            actions.submitClientAnswers(preview.id, answers, traits);
            setPreviewId(null);
            setSent(true);
            go("call");
            say("The answers are in the brief");
          }}
        />
      </div>
    );
  }

  const steps: Array<{ key: Stage; label: string; note: string; done: boolean }> = [
    {
      key: "send",
      label: "Quick ask",
      note: canSend
        ? [
            plan.easy.length > 0 ? plural(plan.easy.length, "question") : "",
            plan.pictures ? "pictures" : "",
          ]
            .filter(Boolean)
            .join(" and ")
        : "None left",
      done: sent || !canSend,
    },
    {
      key: "reply",
      label: "Check reply",
      note: plan.linkAnswered ? "Link answered" : plan.replied ? "Reply added" : "Paste it here",
      done: plan.replied || plan.linkAnswered,
    },
    {
      key: "call",
      label: "Call sheet",
      note: open === 0 ? "Not needed" : stage === "call" ? `${open} left` : `${plan.talk.length} kept`,
      done: open === 0,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 pt-7 pb-16 sm:px-6 sm:pt-10">
      <div className="br-no-print">
        <StepHeading>{open === 0 ? "Nothing left to ask" : "Ask your client"}</StepHeading>
        <p className="mt-2 max-w-[56ch] text-lead text-soft">
          {open === 0
            ? "Every point has an answer."
            : "Easy questions go first. Only what is left moves to a call."}
        </p>
        <nav aria-label="Asking your client" className="mt-6">
          <ol className="grid grid-cols-3 border-b border-line">
            {steps.map((s, i) => (
              <li key={s.key} className="min-w-0">
                <button
                  type="button"
                  aria-current={stage === s.key ? "step" : undefined}
                  onClick={() => go(s.key)}
                  className={`-mb-px flex h-full min-h-14 w-full flex-col items-start border-b-[3px] px-1 pt-1 pb-3 text-left transition-colors sm:px-3 ${
                    stage === s.key
                      ? "border-accent text-text"
                      : "border-transparent text-soft hover:text-text"
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-semibold">
                    {s.done && stage !== s.key ? (
                      <Check size={18} strokeWidth={2.5} className="shrink-0 text-ok" aria-label="Done" />
                    ) : (
                      <span className="hidden tabular-nums sm:inline">{i + 1}.</span>
                    )}
                    {s.label}
                  </span>
                  <span className="text-note text-dim">{s.note}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <div key={stage} ref={stageRef} className={`mt-8 ${forward ? "enter-next" : "enter-back"}`}>
        {stage === "send" && (
          <SendStage
            project={project}
            derived={derived}
            plan={plan}
            actions={actions}
            sent={sent}
            url={url}
            onUrl={setUrl}
            onSent={() => setSent(true)}
            onPreview={setPreviewId}
            onBack={onCheck}
            onReply={() => go("reply")}
            onCall={() => go("call")}
            onBrief={onBrief}
            say={say}
          />
        )}
        {stage === "reply" && (
          <ReplyStage
            project={project}
            derived={derived}
            plan={plan}
            actions={actions}
            onAdd={(text) => addReply(text, "reply")}
            onBack={() => go("send")}
            onCall={() => go("call")}
          />
        )}
        {stage === "call" && (
          <CallStage
            project={project}
            derived={derived}
            plan={plan}
            actions={actions}
            round={round}
            onAdd={(text) => addReply(text, "call")}
            onBack={() => (canSend ? go("reply") : onCheck())}
            backLabel={canSend ? "Back to the reply" : "Back to the check"}
            onMessage={() => go("send")}
            onBrief={onBrief}
          />
        )}
      </div>
    </div>
  );
}

function StageHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 tabIndex={-1} className="font-display text-lead font-semibold outline-none">
      {children}
    </h2>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return (
    <div className="br-no-print mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
      {children}
    </div>
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="btn btn-quiet -ml-3">
      <ArrowLeft size={18} aria-hidden="true" />
      {children}
    </button>
  );
}

/* Stage 1: easy questions in one message, pictures through the link */

function SendStage({
  project,
  derived,
  plan,
  actions,
  sent,
  url,
  onUrl,
  onSent,
  onPreview,
  onBack,
  onReply,
  onCall,
  onBrief,
  say,
}: {
  project: Project;
  derived: DerivedProject;
  plan: AskPlan;
  actions: ProjectActions;
  sent: boolean;
  url: string | null;
  onUrl: (url: string | null) => void;
  onSent: () => void;
  onPreview: (linkId: string) => void;
  onBack: () => void;
  onReply: () => void;
  onCall: () => void;
  onBrief: () => void;
  say: (text: string) => void;
}) {
  const open = derived.openQuestions;
  const openIds = open.map((q) => q.decision);
  // The list is kept from the start, so ticking a box never moves a question.
  const [shown, setShown] = useState(() => plan.easy.map((q) => q.decision));
  const [ticked, setTicked] = useState(() => {
    const chosen = derived.decisions.filter((d) => d.queuedForClient).map((d) => d.id);
    const easy = plan.easy.map((q) => q.decision);
    const both = easy.filter((id) => chosen.includes(id));
    return both.length > 0 ? both : easy;
  });
  const [pictures, setPictures] = useState(plan.pictures);
  const [adding, setAdding] = useState(false);
  const [linkInMessage, setLinkInMessage] = useState(false);
  const [busy, setBusy] = useState(false);

  const visible = open.filter((q) => shown.includes(q.decision));
  const others = open.filter((q) => !shown.includes(q.decision));
  const questions = open.filter((q) => ticked.includes(q.decision));
  const kept = open.length - questions.length - (pictures && !ticked.includes("look_and_feel") ? 1 : 0);
  const full = questions.length >= MAX_QUESTIONS;
  const hint = new Map(plan.easy.map((q) => [q.decision, q.hint]));
  const links = project.clientLinks.filter((l) => !l.revokedAt);
  const message = formatQuestionsForClient(
    questions,
    url && linkInMessage ? { url, pictures } : undefined
  );

  function tick(ids: string[]) {
    setTicked(ids);
    // At least one stays chosen, so the brief never shows none by accident.
    if (ids.length > 0) actions.chooseQuestions(ids, openIds);
  }

  if (visible.length === 0 && !plan.pictures) {
    return (
      <section className="max-w-[44rem]">
        <StageHeading>
          {open.length === 0 ? "Every point has an answer" : "No easy questions left to message"}
        </StageHeading>
        {open.length > 0 && (
          <p className="mt-1 text-soft">
            {plural(open.length, "point")} {open.length === 1 ? "is" : "are"} better settled on a call.
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={open.length === 0 ? onBrief : onCall} className="btn btn-main">
            {open.length === 0 ? "Open the brief" : "Open the call sheet"}
            <ArrowRight size={20} aria-hidden="true" />
          </button>
          {open.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const ids = derived.topQuestions.map((q) => q.decision);
                setShown(ids);
                tick(ids);
              }}
              className="btn btn-second min-h-13"
            >
              Send a message anyway
            </button>
          )}
        </div>
        <Links links={links} actions={actions} onPreview={onPreview} onDeleted={() => onUrl(null)} say={say} />
        <Footer>
          <BackButton onClick={onBack}>Back to the check</BackButton>
        </Footer>
      </section>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <section aria-label="Questions to send">
          <StageHeading>Send the easy questions first</StageHeading>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {visible.map((q) => {
              const on = ticked.includes(q.decision);
              return (
                <li key={q.decision}>
                  <label className={`flex min-h-14 items-start gap-3.5 py-3 ${!on && full ? "opacity-55" : ""}`}>
                    <input
                      type="checkbox"
                      name={`ask-${q.decision}`}
                      checked={on}
                      disabled={!on && full}
                      onChange={() =>
                        tick(on ? ticked.filter((id) => id !== q.decision) : [...ticked, q.decision])
                      }
                      className="check mt-0.5"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-semibold">{q.title}</span>
                        <span className="text-note text-dim">{hint.get(q.decision) ?? "A short answer"}</span>
                      </span>
                      <span className="block text-note text-soft">{q.question}</span>
                    </span>
                  </label>
                </li>
              );
            })}
            {plan.pictures && (
              <li>
                <label className="flex min-h-14 items-start gap-3.5 py-3">
                  <input
                    type="checkbox"
                    name="pictures"
                    checked={pictures}
                    onChange={(e) => setPictures(e.target.checked)}
                    className="check mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-semibold">Three layout pictures</span>
                      <span className="text-note text-dim">Only in the link</span>
                    </span>
                    <span className="block text-note text-soft">
                      Your client marks what they like and what to avoid.
                    </span>
                  </span>
                </label>
              </li>
            )}
          </ul>
          {full && <p className="mt-3 text-note text-dim">Five is the most a client answers at once.</p>}
          {others.length > 0 && !full && (
            <button type="button" aria-expanded={adding} onClick={() => setAdding((a) => !a)} className="btn btn-quiet mt-2 -ml-3">
              <Plus size={18} aria-hidden="true" />
              Add another question
            </button>
          )}
          {adding && !full && (
            <div className="enter mt-1 flex flex-wrap gap-2">
              {others.map((q) => (
                <button
                  key={q.decision}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setShown([...shown, q.decision]);
                    tick([...ticked, q.decision]);
                  }}
                >
                  {q.title}
                </button>
              ))}
            </div>
          )}
          {kept > 0 && (
            <p className="mt-4 text-note text-soft">
              Kept for a call: {plural(kept, "point")}. You only need it if they are still open after
              the reply.
            </p>
          )}
        </section>

        <div>
          <section aria-labelledby="message-title">
            <h3 id="message-title" className="font-display text-lead font-semibold">
              Your message
            </h3>
            <div className="mt-3 rounded-2xl rounded-br-sm bg-ok-bg px-5 py-4 [overflow-wrap:anywhere] whitespace-pre-wrap">
              {questions.length === 0 ? "Pick at least one question." : message}
            </div>
            {questions.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <CopyButton label="Copy the message" getText={() => message} onCopied={onSent} />
                <p className="text-note text-dim">Paste it into WhatsApp, email or any chat.</p>
              </div>
            )}
          </section>

          <section aria-labelledby="link-title" className="mt-8 border-t border-line pt-6">
            <h3 id="link-title" className="font-display text-lead font-semibold">
              Or let them tap through it
            </h3>
            <p className="mt-1 text-note text-soft">
              A page with one question at a time{pictures ? " and the pictures" : ""}. No sign-up. It
              works for 14 days, for now only in this browser, so use it to try the page out.
            </p>
            {url ? (
              <div className="enter mt-4" role="status">
                <p className="font-semibold">Your link is ready</p>
                <p className="mt-1 text-note break-all text-soft">{url}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <CopyButton label="Copy the link" className="btn btn-second" getText={() => url} />
                  <a href={url} target="_blank" rel="noopener" className="btn btn-quiet">
                    Open it
                  </a>
                </div>
                <label className="mt-3 flex min-h-11 items-center gap-3.5">
                  <input
                    type="checkbox"
                    name="link-in-message"
                    checked={linkInMessage}
                    onChange={(e) => setLinkInMessage(e.target.checked)}
                    className="check"
                  />
                  Put it in the message
                </label>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy || (questions.length === 0 && !pictures)}
                onClick={async () => {
                  setBusy(true);
                  const token = await actions.createLink(ticked, pictures);
                  onUrl(`${window.location.origin}/c/${token}`);
                  onSent();
                  setBusy(false);
                }}
                className="btn btn-second mt-4 min-h-13"
              >
                <Link2 size={20} aria-hidden="true" />
                Create the client link
              </button>
            )}
            <Links links={links} actions={actions} onPreview={onPreview} onDeleted={() => onUrl(null)} say={say} />
          </section>
        </div>
      </div>
      <Footer>
        <BackButton onClick={onBack}>Back to the check</BackButton>
        <button type="button" onClick={onReply} className={`btn ${sent ? "btn-main" : "btn-second min-h-13"}`}>
          {sent ? "Check their reply" : "Already got a reply?"}
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </Footer>
    </>
  );
}

function Links({
  links,
  actions,
  onPreview,
  onDeleted,
  say,
}: {
  links: Project["clientLinks"];
  actions: ProjectActions;
  onPreview: (linkId: string) => void;
  onDeleted: () => void;
  say: (text: string) => void;
}) {
  if (links.length === 0) return null;
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short" });
  return (
    <div className="mt-6">
      <h4 className="font-semibold">Links you made</h4>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {links.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 py-3">
            <span className="min-w-0 flex-1">
              <span className="block">
                {plural(l.questionDecisions.length, "question")}
                {l.includeSketches ? " and pictures" : ""}, made {date(l.createdAt)}
              </span>
              <span className={`block text-note ${l.submittedAt ? "text-ok" : "text-dim"}`}>
                {l.submittedAt ? "Answered" : `Waiting. Works until ${date(l.expiresAt)}`}
              </span>
            </span>
            <button type="button" onClick={() => onPreview(l.id)} className="btn btn-second">
              <Eye size={18} aria-hidden="true" />
              Preview
            </button>
            <button
              type="button"
              aria-label={`Delete the link made ${date(l.createdAt)}`}
              onClick={() => {
                actions.deleteLink(l.id);
                onDeleted();
                say("The link no longer works");
              }}
              className="btn btn-quiet"
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* Stage 2: check the reply */

function useSampleReply(project: Project) {
  return SAMPLE_REQUESTS.find((s) => s.text.trim() === project.messages[0]?.rawText.trim())
    ?.suggestedFollowUp;
}

function PasteForm({
  id,
  label,
  placeholder,
  sample,
  sampleLabel,
  submitLabel,
  onAdd,
}: {
  id: string;
  label: string;
  placeholder: string;
  sample?: string;
  sampleLabel: string;
  submitLabel: string;
  onAdd: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const warnings = useMemo(() => detectSensitiveData(text), [text]);
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!text.trim()) return;
        onAdd(text.trim());
        setText("");
      }}
    >
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        name={id}
        rows={5}
        maxLength={8000}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        className="field mt-2 resize-y bg-panel"
      />
      {warnings.length > 0 && (
        <p role="alert" className="mt-3 rounded-xl bg-ask-bg px-4 py-3 text-note">
          This looks like it contains {warnings.join(" and ")}. Please remove it before you continue.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="submit" disabled={!text.trim()} className="btn btn-main">
          {submitLabel}
          <ArrowRight size={20} aria-hidden="true" />
        </button>
        {sample && !text && (
          <button type="button" onClick={() => setText(sample)} className="btn btn-second min-h-13">
            {sampleLabel}
          </button>
        )}
      </div>
    </form>
  );
}

function ReplyStage({
  project,
  derived,
  plan,
  actions,
  onAdd,
  onBack,
  onCall,
}: {
  project: Project;
  derived: DerivedProject;
  plan: AskPlan;
  actions: ProjectActions;
  onAdd: (text: string) => void;
  onBack: () => void;
  onCall: () => void;
}) {
  const sample = useSampleReply(project);
  const isCallSummary = /^call\s+summary/i.test(sample ?? "");
  const asked = derived.topQuestions.filter(
    (q) =>
      plan.easy.some((e) => e.decision === q.decision) ||
      derived.decisions.some((d) => d.id === q.decision && d.queuedForClient)
  );
  return (
    <div className="max-w-[44rem]">
      {plan.linkAnswered && (
        <section className="mb-8 rounded-2xl bg-ok-bg px-5 py-4" role="status">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 font-semibold">
              <Check size={20} strokeWidth={2.5} className="text-ok" aria-hidden="true" />
              Your client answered the link
            </p>
            <button type="button" onClick={onCall} className="btn btn-main">
              See what is left
              <ArrowRight size={20} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}
      <Traits derived={derived} actions={actions} />
      <StageHeading>What did they write back?</StageHeading>
      <p className="mt-1 mb-5 text-soft">
        {asked.length > 0
          ? `You asked about: ${asked.map((q) => q.title.toLowerCase()).join(", ")}.`
          : "We check it and show whether a call is still needed."}
      </p>
      <PasteForm
        id="reply"
        label="Paste their reply"
        placeholder="From WhatsApp, email or any chat"
        sample={isCallSummary ? undefined : sample}
        sampleLabel="Use the example reply"
        submitLabel="Check the reply"
        onAdd={onAdd}
      />
      <Footer>
        <BackButton onClick={onBack}>Back to quick ask</BackButton>
        <button type="button" onClick={onCall} className="btn btn-quiet -mr-3">
          Skip to the call sheet
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </Footer>
    </div>
  );
}

function Traits({ derived, actions }: { derived: DerivedProject; actions: ProjectActions }) {
  const { liked, disliked } = derived.visualTraits;
  if (liked.length + disliked.length === 0) return null;
  return (
    <section aria-labelledby="traits-title" className="br-no-print mb-8">
      <h2 id="traits-title" className="font-semibold">
        Marked on the pictures
      </h2>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {[...liked.map((t) => ({ ...t, like: true })), ...disliked.map((t) => ({ ...t, like: false }))].map((t) => (
          <li key={`${t.sketchId}:${t.traitId}`} className="flex items-center gap-3 py-1.5">
            <span className="min-w-0 flex-1">
              <span className={t.like ? "text-ok" : "text-clash"}>{t.like ? "Likes" : "Avoid"}</span>: {t.label}
            </span>
            <button
              type="button"
              onClick={() => actions.markTrait(t.sketchId, t.traitId, "neutral")}
              aria-label={`Remove ${t.label}`}
              className="btn btn-quiet"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* Stage 3: what changed, what is left, and the call */

const REASON_NOTE: Record<TalkReason, string> = {
  "Two answers": "Two answers",
  "Needs detail": "Needs detail",
  "Still open": "Still open",
  "Over five": "Did not fit in the message",
  Pictures: "Send the link, or talk about websites they like",
};

function CallStage({
  project,
  derived,
  plan,
  actions,
  round,
  onAdd,
  onBack,
  backLabel,
  onMessage,
  onBrief,
}: {
  project: Project;
  derived: DerivedProject;
  plan: AskPlan;
  actions: ProjectActions;
  round: Round | null;
  onAdd: (text: string) => void;
  onBack: () => void;
  backLabel: string;
  onMessage: () => void;
  onBrief: () => void;
}) {
  const [showSheet, setShowSheet] = useState(false);
  const sample = useSampleReply(project);
  const open = derived.openQuestions.length;
  const reasons = new Map(plan.talk.map((q) => [q.decision, q.reason]));
  const topics: Array<Question & { reason: TalkReason }> = [
    ...plan.talk.filter((q) => q.reason !== "Two answers"),
    ...plan.easy.map((q) => ({ ...q, reason: "Still open" as const })),
  ];
  const settled = round ? Math.max(0, derived.counts.confirmed - round.confirmed) : 0;
  const checked = { link: "Link answers", reply: "Reply", call: "Call notes" };

  return (
    <div className="max-w-[48rem]">
      {round && (
        <p role="status" className={`br-no-print mb-6 rounded-2xl px-5 py-4 ${settled > 0 ? "bg-ok-bg" : "bg-ask-bg"}`}>
          <span className="font-semibold">{checked[round.from]} checked.</span>{" "}
          {settled > 0
            ? `${plural(settled, "more point")} confirmed.`
            : round.foundNothing
              ? "We found nothing new in it. You can mark the words yourself in the full list."
              : "No new point is confirmed."}{" "}
          {open > 0 && `${plural(open, "point")} still open.`}
        </p>
      )}
      <Traits derived={derived} actions={actions} />

      {open === 0 ? (
        <section className="br-no-print">
          <StageHeading>All confirmed, no call needed</StageHeading>
          <button type="button" onClick={onBrief} className="btn btn-main mt-5">
            Open the brief
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </section>
      ) : (
        <>
          <section className="br-no-print" aria-label="What to settle on the call">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <StageHeading>
                {plural(open, "point")} to settle on a call
              </StageHeading>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-expanded={showSheet} onClick={() => setShowSheet((v) => !v)} className="btn btn-quiet">
                  <Eye size={18} aria-hidden="true" />
                  {showSheet ? "Hide the sheet" : "Preview the sheet"}
                </button>
                <button type="button" onClick={() => window.print()} className="btn btn-second">
                  <Printer size={18} aria-hidden="true" />
                  Print the call sheet
                </button>
              </div>
            </div>

            {derived.openConflicts.length > 0 && (
              <ul className="mt-4 space-y-6 rounded-2xl bg-clash-bg px-5 py-5">
                {derived.openConflicts.map((c) => (
                  <ClashItem key={c.id} conflict={c} actions={actions} question={derived.openQuestions.find((q) => q.decision === c.decision)?.question ?? c.summary} />
                ))}
              </ul>
            )}

            {topics.length > 0 && (
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {topics.map((q) => (
                  <li key={q.decision} className="py-3">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-semibold">{q.title}</span>
                      <span className="text-note text-dim">
                        {REASON_NOTE[reasons.get(q.decision) ?? q.reason]}
                      </span>
                    </span>
                    <span className="block text-soft">{q.question}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className={showSheet ? "enter mt-6" : "br-print-only"}>
            <CallSheet project={project} derived={derived} />
          </div>

          <section className="br-no-print mt-10" aria-labelledby="notes-title">
            <h3 id="notes-title" className="flex items-center gap-2 font-display text-lead font-semibold">
              <Phone size={20} aria-hidden="true" />
              After the call
            </h3>
            <p className="mt-1 mb-4 text-soft">
              Paste what you agreed. We check it again and update the brief; the first message stays
              as it was.
            </p>
            <PasteForm
              id="call-notes"
              label="Your notes"
              placeholder="Confirmed 5 pages. Launch on 31 January."
              sample={sample}
              sampleLabel="Use the example notes"
              submitLabel="Check the notes"
              onAdd={onAdd}
            />
          </section>
        </>
      )}

      <Footer>
        <BackButton onClick={onBack}>{backLabel}</BackButton>
        {open > 0 && (
          <div className="flex flex-wrap gap-2">
            {plan.replied && (
              <button type="button" onClick={onMessage} className="btn btn-quiet">
                Send another message
              </button>
            )}
            <button type="button" onClick={onBrief} className="btn btn-second min-h-13">
              Open the brief with {plural(open, "gap")}
              <ArrowRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}
      </Footer>
    </div>
  );
}

function ClashItem({
  conflict: c,
  question,
  actions,
}: {
  conflict: ConflictRecord;
  question: string;
  actions: ProjectActions;
}) {
  const [note, setNote] = useState("");
  // Two topics that clash need a new answer; picking one side would not settle it.
  const needsAnswer = c.acrossTopics;
  return (
    <li>
      <p className="font-semibold">{c.decisionTitle}</p>
      <p className="mt-0.5 text-soft">{question}</p>
      <label className="mt-3 block text-note text-soft" htmlFor={`clash-${c.id}`}>
        {needsAnswer ? "What did you agree?" : "A note, if you want one"}
      </label>
      <input
        id={`clash-${c.id}`}
        name={`clash-${c.id}`}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="field mt-1 min-h-11 bg-panel"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {needsAnswer ? (
          <button
            type="button"
            disabled={!note.trim()}
            onClick={() => actions.setStatus(c.decision, "confirmed", note.trim())}
            className="btn btn-second"
          >
            Save this answer
          </button>
        ) : (
          <>
            <button type="button" onClick={() => actions.resolveConflict(c, "keep_a", note)} className="btn btn-second">
              Keep &ldquo;{c.findingA.quote}&rdquo;
            </button>
            <button type="button" onClick={() => actions.resolveConflict(c, "keep_b", note)} className="btn btn-second">
              Keep &ldquo;{c.findingB.quote}&rdquo;
            </button>
          </>
        )}
        <button type="button" onClick={() => actions.resolveConflict(c, "keep_tbc", note)} className="btn btn-quiet">
          Leave it open
        </button>
      </div>
    </li>
  );
}
