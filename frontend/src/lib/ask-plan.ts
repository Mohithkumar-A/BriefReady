import { DerivedProject, Project } from "./schema";

/** The most a client will comfortably answer in one message. */
export const MAX_QUESTIONS = 5;

export type Question = DerivedProject["openQuestions"][number];
export type AskItem = Question & { hint: string };
export type TalkReason = "Two answers" | "Needs detail" | "Still open" | "Over five" | "Pictures";
export type TalkItem = Question & { reason: TalkReason };

export interface AskPlan {
  /** Short questions that suit a message: yes or no, a date, a range, a name. */
  easy: AskItem[];
  /** How it looks is asked with pictures, which only the link can show. */
  pictures: boolean;
  /** What needs a conversation, kept for the call sheet. */
  talk: TalkItem[];
  /** A reply or call notes were added, so what is still open goes to the call. */
  replied: boolean;
  linkAnswered: boolean;
}

/** What kind of answer a question needs. */
const HINT: Record<string, string> = {
  hosting_accounts: "Yes or no",
  post_launch_support: "Yes or no",
  booking_mode: "Pick one",
  approver: "A name",
  budget: "A range",
  deadline: "A date",
  content_owner: "Who and when",
  deliverable: "A few words",
};

/** Points with several parts, which are easier to explain out loud. */
const ALWAYS_TALK = new Set(["definition_of_done", "shop_payment_delivery"]);
const TALK_WHEN_VAGUE = new Set(["pages", "features", "goal_audience"]);

/**
 * Sorts the open questions into three stages: ask the easy ones first, check
 * the reply, and call only about what is left. Fixed rules, no guessing.
 */
export function planAsk(project: Project, derived: DerivedProject): AskPlan {
  const byId = new Map(derived.decisions.map((d) => [d.id, d]));
  const links = project.clientLinks.filter((l) => !l.revokedAt && l.submittedAt);
  const replied = project.messages.length > 1;
  const { liked, disliked } = derived.visualTraits;
  const picturesDone =
    links.some((l) => l.includeSketches) || liked.length > 0 || disliked.length > 0;

  const candidates: AskItem[] = [];
  const talk: TalkItem[] = [];
  let pictures = false;

  for (const q of derived.openQuestions) {
    const d = byId.get(q.decision);
    if (!d) continue;
    const hint = HINT[d.id] ?? "A short answer";
    if (d.conflict && !d.conflict.resolved) {
      talk.push({ ...q, reason: "Two answers" });
    } else if (d.id === "look_and_feel") {
      if (project.isDesignWork && !picturesDone) {
        pictures = true;
        talk.push({ ...q, reason: "Pictures" });
      } else {
        talk.push({ ...q, reason: replied || picturesDone ? "Still open" : "Needs detail" });
      }
    } else if (replied) {
      talk.push({ ...q, reason: "Still open" });
    } else if (d.queuedForClient) {
      // The freelancer already chose to send this one.
      candidates.push({ ...q, hint });
    } else if (ALWAYS_TALK.has(d.id) || (TALK_WHEN_VAGUE.has(d.id) && d.status === "unclear")) {
      talk.push({ ...q, reason: "Needs detail" });
    } else {
      candidates.push({ ...q, hint });
    }
  }

  // A question the freelancer chose always gets a place; the order stays the same.
  const queued = (q: AskItem) => byId.get(q.decision)?.queuedForClient ?? false;
  const room = new Set(
    [...candidates.filter(queued), ...candidates.filter((q) => !queued(q))].slice(0, MAX_QUESTIONS)
  );
  const easy = candidates.filter((q) => room.has(q));
  for (const q of candidates) {
    if (!room.has(q)) {
      const { decision, title, priority, question, basis } = q;
      talk.push({ decision, title, priority, question, basis, reason: "Over five" });
    }
  }
  const rank: TalkReason[] = ["Two answers", "Needs detail", "Still open", "Over five", "Pictures"];
  talk.sort((a, b) => rank.indexOf(a.reason) - rank.indexOf(b.reason));

  return {
    easy,
    pictures,
    talk,
    replied,
    linkAnswered: links.length > 0,
  };
}
