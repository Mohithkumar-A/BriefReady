"use client";

import { ArrowRight, Eye, Link2, MessageSquareReply, MessageSquareText, Phone, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { formatQuestionsForClient } from "@/lib/format";
import { detectSensitiveData } from "@/lib/rules";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import { DerivedProject, Project } from "@/lib/schema";
import { CallSheet } from "./CallSheet";
import { ClientPortal, clientQuestions } from "./ClientPortal";
import { ProjectActions } from "./useProjectActions";
import { CopyButton, StepHeading } from "./ui";

type Way = "message" | "link" | "call" | "reply";
const MAX_QUESTIONS = 5;

const WAYS: Array<{ key: Way; label: string; icon: typeof Link2 }> = [
  { key: "message", label: "Send a message", icon: MessageSquareText },
  { key: "link", label: "Share a link", icon: Link2 },
  { key: "call", label: "Call them", icon: Phone },
  { key: "reply", label: "I have a reply", icon: MessageSquareReply },
];

export function AskScreen({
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
  const [way, setWay] = useState<Way>("message");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(() =>
    derived.topQuestions.map((q) => q.decision)
  );
  const openIds = derived.openQuestions.map((q) => q.decision);
  const selected = picked.filter((id) => openIds.includes(id));
  const questions = derived.openQuestions.filter((q) => selected.includes(q.decision));
  const nothingOpen = derived.openQuestions.length === 0;

  function pick(ids: string[]) {
    setPicked(ids);
    // At least one question stays chosen, so the brief never shows none by accident.
    if (ids.length > 0) actions.chooseQuestions(ids, openIds);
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
            actions.submitClientAnswers(preview.id, answers, traits);
            setPreviewId(null);
            say("The answers are in the brief");
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-7 pb-16 sm:px-6 sm:pt-10">
      <div className="br-no-print">
        <StepHeading>{nothingOpen ? "Nothing left to ask" : "Ask your client"}</StepHeading>
        <p className="mt-2 max-w-[56ch] text-lead text-soft">
          {nothingOpen
            ? "Every point has an answer. You can still add a reply or call notes here."
            : "Choose how you want to ask. The questions are already written."}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="How to ask">
          {WAYS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={way === key}
              onClick={() => setWay(key)}
              className={`btn ${way === key ? "border-accent bg-ok-bg text-text" : "btn-second font-medium"}`}
            >
              <Icon size={19} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div key={way} className="enter mt-8">
        {(way === "message" || way === "link") && (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-12">
            <QuestionPicker derived={derived} selected={selected} onPick={pick} />
            {way === "message" ? (
              <section aria-labelledby="message-title">
                <h2 id="message-title" className="font-display text-lead font-semibold">
                  Your message
                </h2>
                <div className="mt-3 rounded-2xl rounded-br-sm bg-ok-bg px-5 py-4 whitespace-pre-wrap">
                  {questions.length === 0 && !nothingOpen
                    ? "Pick at least one question."
                    : formatQuestionsForClient(questions)}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {(questions.length > 0 || nothingOpen) && (
                    <CopyButton
                      label="Copy the message"
                      getText={() => formatQuestionsForClient(questions)}
                    />
                  )}
                  <button type="button" onClick={() => setWay("reply")} className="btn btn-quiet min-h-13">
                    I have a reply
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-3 text-note text-dim">Paste it into WhatsApp, email or any chat.</p>
              </section>
            ) : (
              <LinkPanel
                project={project}
                derived={derived}
                actions={actions}
                questionIds={questions.map((q) => q.decision)}
                onPreview={setPreviewId}
                say={say}
              />
            )}
          </div>
        )}
        {way === "call" && <CallSheet project={project} derived={derived} onReply={() => setWay("reply")} />}
        {way === "reply" && (
          <ReplyPanel project={project} actions={actions} onCheck={onCheck} onBrief={onBrief} />
        )}
      </div>

      <div className="br-no-print mt-12 border-t border-line pt-4">
        <button type="button" onClick={onBrief} className="btn btn-quiet -ml-3">
          Go to the brief without asking
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function QuestionPicker({
  derived,
  selected,
  onPick,
}: {
  derived: DerivedProject;
  selected: string[];
  onPick: (ids: string[]) => void;
}) {
  const [all, setAll] = useState(false);
  // The order is kept from the start, so ticking a box never moves it.
  const [firstShown] = useState(() => new Set(selected));
  const open = derived.openQuestions;
  if (open.length === 0) return null;
  const visible = all ? open : open.filter((q) => firstShown.has(q.decision) || selected.includes(q.decision));
  const hidden = open.length - visible.length;
  const full = selected.length >= MAX_QUESTIONS;

  return (
    <section aria-labelledby="pick-title">
      <h2 id="pick-title" className="font-display text-lead font-semibold">
        What to ask
      </h2>
      <p className="mt-1 text-note text-dim">
        {full
          ? "Five is the most a client will comfortably answer at once. Ask the rest later."
          : "Up to five questions."}
      </p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {visible.map((q) => {
          const on = selected.includes(q.decision);
          return (
            <li key={q.decision}>
              <label className={`flex min-h-14 items-start gap-3.5 py-3 ${!on && full ? "opacity-55" : ""}`}>
                <input
                  type="checkbox"
                  name={`ask-${q.decision}`}
                  checked={on}
                  disabled={!on && full}
                  onChange={() =>
                    onPick(on ? selected.filter((id) => id !== q.decision) : [...selected, q.decision])
                  }
                  className="check mt-0.5"
                />
                <span className="min-w-0">
                  <span className="block font-semibold">{q.title}</span>
                  <span className="block text-note text-soft">{q.question}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {(hidden > 0 || all) && open.length > firstShown.size && (
        <button type="button" onClick={() => setAll((a) => !a)} className="btn btn-quiet mt-2 -ml-3">
          {all ? "Show fewer" : `Show ${hidden} more`}
        </button>
      )}
    </section>
  );
}

function LinkPanel({
  project,
  derived,
  actions,
  questionIds,
  onPreview,
  say,
}: {
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  questionIds: string[];
  onPreview: (linkId: string) => void;
  say: (text: string) => void;
}) {
  const [pictures, setPictures] = useState(project.isDesignWork);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const links = project.clientLinks.filter((l) => !l.revokedAt);
  const { liked, disliked } = derived.visualTraits;

  return (
    <div className="space-y-8">
      <section aria-labelledby="link-title">
        <h2 id="link-title" className="font-display text-lead font-semibold">
          A private page for your client
        </h2>
        <p className="mt-1 text-soft">
          They answer one question at a time, without signing up. The link stops working after 14
          days.
        </p>
        <label className="mt-4 flex min-h-11 items-start gap-3.5">
          <input
            type="checkbox"
            name="pictures"
            checked={pictures}
            onChange={(e) => setPictures(e.target.checked)}
            className="check mt-0.5"
          />
          <span>
            Show three layout pictures
            <span className="block text-note text-dim">
              Clients mark what they like and what to avoid.
            </span>
          </span>
        </label>
        <button
          type="button"
          disabled={busy || (questionIds.length === 0 && !pictures)}
          onClick={async () => {
            setBusy(true);
            const token = await actions.createLink(questionIds, pictures);
            setUrl(`${window.location.origin}/c/${token}`);
            setBusy(false);
          }}
          className="btn btn-main mt-5"
        >
          <Link2 size={20} aria-hidden="true" />
          Create the link
        </button>
        <p className="mt-3 rounded-xl bg-ask-bg px-4 py-3 text-note">
          In this version the link opens only in this browser. Use it to try the client&rsquo;s page.
          To reach a real client, send the message instead.
        </p>

        {url && (
          <div className="enter mt-4 rounded-2xl bg-panel p-4" role="status">
            <p className="font-semibold">Your link is ready</p>
            <p className="mt-1 text-note break-all text-soft">{url}</p>
            <p className="mt-1 text-note text-dim">
              Copy it now. For safety it is shown only once.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton label="Copy the link" className="btn btn-second" getText={() => url} />
              <a href={url} target="_blank" rel="noopener" className="btn btn-quiet">
                Open it
              </a>
            </div>
          </div>
        )}
      </section>

      {links.length > 0 && (
        <section aria-labelledby="links-title">
          <h2 id="links-title" className="font-semibold">
            Links you made
          </h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {links.map((l) => {
              const day = new Date(l.createdAt).toLocaleDateString("en", { day: "numeric", month: "short" });
              const until = new Date(l.expiresAt).toLocaleDateString("en", { day: "numeric", month: "short" });
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-2 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block">
                      {l.questionDecisions.length}{" "}
                      {l.questionDecisions.length === 1 ? "question" : "questions"}
                      {l.includeSketches ? " and pictures" : ""}, made {day}
                    </span>
                    <span className={`block text-note ${l.submittedAt ? "text-ok" : "text-dim"}`}>
                      {l.submittedAt ? "Answered" : `Not answered yet. Works until ${until}`}
                    </span>
                  </span>
                  <button type="button" onClick={() => onPreview(l.id)} className="btn btn-second">
                    <Eye size={18} aria-hidden="true" />
                    Preview
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete the link made ${day}`}
                    onClick={() => {
                      actions.deleteLink(l.id);
                      setUrl(null);
                      say("The link no longer works");
                    }}
                    className="btn btn-quiet"
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {liked.length + disliked.length > 0 && (
        <section aria-labelledby="traits-title">
          <h2 id="traits-title" className="font-semibold">
            Marked on the pictures
          </h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {[...liked.map((t) => ({ ...t, like: true })), ...disliked.map((t) => ({ ...t, like: false }))].map(
              (t) => (
                <li key={`${t.sketchId}:${t.traitId}`} className="flex items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1">
                    <span className={t.like ? "text-ok" : "text-clash"}>{t.like ? "Likes" : "Avoid"}</span>:{" "}
                    {t.label}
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
              )
            )}
          </ul>
        </section>
      )}
    </div>
  );
}

function ReplyPanel({
  project,
  actions,
  onCheck,
  onBrief,
}: {
  project: Project;
  actions: ProjectActions;
  onCheck: () => void;
  onBrief: () => void;
}) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"follow_up" | "call_notes">("follow_up");
  const [result, setResult] = useState<ReturnType<ProjectActions["addReply"]> | null>(null);
  const warnings = useMemo(() => detectSensitiveData(text), [text]);
  const sampleReply = SAMPLE_REQUESTS.find((s) => s.text === project.messages[0]?.rawText)?.suggestedFollowUp;

  if (result) {
    const { settled, conflicts, found } = result;
    return (
      <section className="max-w-[44rem]" role="status">
        <h2 className="font-display text-title font-semibold">
          {found === 0
            ? "Saved, but we found nothing new in it"
            : settled > 0
              ? `${settled} more ${settled === 1 ? "point is" : "points are"} confirmed`
              : "The reply is added"}
        </h2>
        <p className="mt-2 text-lead text-soft">
          {conflicts > 0
            ? `${conflicts} ${conflicts === 1 ? "point has" : "points have"} two different answers. You decide which one is right.`
            : found === 0
              ? "You can mark the words yourself in the full list."
              : "Nothing in it disagrees with what you had."}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={conflicts > 0 || found === 0 ? onCheck : onBrief} className="btn btn-main">
            {conflicts > 0 ? "Decide now" : found === 0 ? "Go to the check" : "Open the brief"}
            <ArrowRight size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setText("");
            }}
            className="btn btn-second min-h-13"
          >
            Add another
          </button>
        </div>
      </section>
    );
  }

  return (
    <form
      className="max-w-[44rem]"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) setResult(actions.addReply(text.trim(), kind));
      }}
    >
      <fieldset>
        <legend className="font-semibold">What do you want to add?</legend>
        <div className="mt-2 flex flex-wrap gap-x-7">
          {(
            [
              ["follow_up", "My client's reply"],
              ["call_notes", "My notes from a call"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name="reply-kind"
                checked={kind === key}
                onChange={() => setKind(key)}
                className="check"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="reply" className="mt-4 block font-semibold">
        Paste it here
      </label>
      <textarea
        id="reply"
        name="reply"
        rows={6}
        maxLength={8000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="field mt-2 resize-y bg-panel"
      />
      {warnings.length > 0 && (
        <p role="alert" className="mt-3 rounded-xl bg-ask-bg px-4 py-3 text-note">
          This looks like it contains {warnings.join(" and ")}. Please remove it before you continue.
        </p>
      )}
      <p className="mt-2 text-note text-dim">
        The first message stays as it was. If the two disagree, you see both and decide.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="submit" disabled={!text.trim()} className="btn btn-main">
          Add to the project
        </button>
        {sampleReply && !text && (
          <button type="button" onClick={() => setText(sampleReply)} className="btn btn-second min-h-13">
            Use the example reply
          </button>
        )}
      </div>
    </form>
  );
}
