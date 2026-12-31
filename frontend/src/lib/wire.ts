import { z } from "zod";
import { FindingInputSchema } from "./schema";

/** What the browser and the server say to each other. Both sides check it. */

export const MAX_MESSAGE = 8_000;
export const MAX_ANSWER = 2_000;
export const MAX_LINK_QUESTIONS = 5;

const decisionId = z.string().min(1).max(80);
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/);
const secret = z.string().regex(/^[0-9a-f]{48}$/);

export const TopicSchema = z.object({ id: decisionId, title: z.string().min(1).max(80) });
export type Topic = z.infer<typeof TopicSchema>;

export const ReadRequest = z.object({
  text: z.string().min(1).max(MAX_MESSAGE),
  topics: z.array(TopicSchema).max(30),
});
export const ReadReply = z.object({
  source: z.enum(["ai", "basic"]),
  findings: z.array(FindingInputSchema).max(80),
});

export const ClientQuestionSchema = z.object({
  decision: decisionId,
  title: z.string().min(1).max(80),
  question: z.string().min(1).max(600),
  quickAnswers: z.array(z.string().min(1).max(300)).max(8),
  isConflict: z.boolean().optional(),
  /** A second, closely related topic asked on the same screen, with its own box. */
  also: TopicSchema.optional(),
});
export type ClientQuestion = z.infer<typeof ClientQuestionSchema>;

const sketchIds = z.array(z.string().min(1).max(40)).max(3);

export const CreateLinkRequest = z
  .object({
    clientHash: fingerprint,
    ownerHash: fingerprint,
    title: z.string().min(1).max(200),
    questions: z.array(ClientQuestionSchema).max(MAX_LINK_QUESTIONS),
    sketchIds,
  })
  .refine((l) => l.questions.length > 0 || l.sketchIds.length > 0)
  .refine((l) => new Set(l.questions.map((q) => q.decision)).size === l.questions.length)
  .refine((l) => l.clientHash !== l.ownerHash);
export const CreateLinkReply = z.object({ expiresAt: z.string() });

export const OpenLinkRequest = z.object({ token: secret });
export const OpenLinkReply = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("open"),
    title: z.string(),
    questions: z.array(ClientQuestionSchema),
    sketchIds,
  }),
  z.object({ state: z.literal("answered") }),
  z.object({ state: z.literal("closed") }),
]);
export type OpenedLink = Extract<z.infer<typeof OpenLinkReply>, { state: "open" }>;

export const ClientAnswerSchema = z.object({
  decision: decisionId,
  text: z.string().trim().min(1).max(MAX_ANSWER),
});
export type ClientAnswer = z.infer<typeof ClientAnswerSchema>;

export const AnswerLinkRequest = z
  .object({
    token: secret,
    answers: z.array(ClientAnswerSchema).max(MAX_LINK_QUESTIONS * 2 + 1),
    callRequested: z.boolean(),
  })
  .refine((a) => a.answers.length > 0 || a.callRequested)
  .refine((a) => new Set(a.answers.map((x) => x.decision)).size === a.answers.length);
export const AnswerLinkReply = z.object({ state: z.enum(["saved", "answered", "closed"]) });

export const OwnerRequest = z.object({ key: secret });
export const ResultsReply = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("answered"),
    answers: z.array(ClientAnswerSchema),
    callRequested: z.boolean(),
    submittedAt: z.string(),
  }),
  z.object({ state: z.literal("waiting") }),
  z.object({ state: z.literal("gone") }),
]);
export type LinkResults = Extract<z.infer<typeof ResultsReply>, { state: "answered" }>;
export const RewordRequest = z.object({
  questions: z
    .array(
      z.object({
        decision: decisionId,
        question: z.string().min(1).max(600),
        quotes: z.array(z.string().max(400)).max(8),
      })
    )
    .min(1)
    .max(MAX_LINK_QUESTIONS),
});
export type Rewordable = z.infer<typeof RewordRequest>["questions"][number];
export const RewordReply = z.object({
  words: z.record(z.string(), z.string().min(1).max(200)),
});

export const DeleteLinkReply = z.object({ deleted: z.literal(true) });
