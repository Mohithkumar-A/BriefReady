import { z } from "zod";

export const BASE_DECISIONS = [
  "deliverable",
  "pages",
  "features",
  "deadline",
  "content_owner",
  "definition_of_done",
  "goal_audience",
  "look_and_feel",
  "budget",
  "hosting_accounts",
  "approver",
  "post_launch_support",
] as const;

export const FOLLOW_UP_DECISIONS = [
  "booking_mode",
  "shop_payment_delivery",
] as const;

export const DECISION_IDS = [...BASE_DECISIONS, ...FOLLOW_UP_DECISIONS] as const;

export type BuiltInDecisionId = (typeof DECISION_IDS)[number];
export type DecisionId = BuiltInDecisionId | `custom:${string}`;

export const PrioritySchema = z.enum(["high", "medium", "low"]);
export type Priority = z.infer<typeof PrioritySchema>;

export const AIReadingSchema = z.enum(["stated", "vague", "ruled_out"]);
export type AIReading = z.infer<typeof AIReadingSchema>;

/**
 * The AI's ONLY allowed output shape (per final1.md Section 6).
 * There is intentionally NO "confirmed" field and NO "missing" field.
 */
export const FindingInputSchema = z.object({
  line: z.number().int().min(1),
  quote: z.string().min(1),
  decision: z.string().min(1),
  reading: AIReadingSchema,
  label: z.string().min(1),
});
export type FindingInput = z.infer<typeof FindingInputSchema>;

export const RuleOutcomeSchema = z.enum([
  "confirmed",
  "unclear",
  "ruled_out",
  "discarded",
]);
export type RuleOutcome = z.infer<typeof RuleOutcomeSchema>;

export const StoredFindingSchema = z.object({
  id: z.string(),
  messageId: z.string(),
  line: z.number().int().min(1),
  quote: z.string(),
  startOffset: z.number().int().min(0),
  endOffset: z.number().int().min(0),
  decision: z.string(),
  reading: AIReadingSchema,
  displayLabel: z.string(),
  labelSanitized: z.boolean(),
  origin: z.enum(["ai", "manual", "client"]),
  createdAt: z.string(),
});
export type StoredFinding = z.infer<typeof StoredFindingSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  kind: z.enum(["initial", "follow_up", "call_notes", "client_reply"]),
  label: z.string(),
  rawText: z.string(),
  createdAt: z.string(),
  analyzedMode: z.enum(["local_demo", "manual_fallback", "api"]),
});
export type Message = z.infer<typeof MessageSchema>;

export const CustomDecisionSchema = z.object({
  id: z.string(),
  title: z.string().min(2).max(80),
  priority: PrioritySchema,
  question: z.string().min(5).max(240),
  createdAt: z.string(),
});
export type CustomDecision = z.infer<typeof CustomDecisionSchema>;

/**
 * Append-only human choices. Nothing is overwritten; history comes free.
 */
export const ChoiceSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string(),
    type: z.literal("set_status"),
    decision: z.string(),
    status: z.enum(["confirmed", "unclear", "ruled_out"]),
    value: z.string().optional(),
    note: z.string().optional(),
    actor: z.enum(["freelancer", "client"]),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("edit_brief_line"),
    decision: z.string(),
    text: z.string(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("remove_finding"),
    findingId: z.string(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("resolve_conflict"),
    decision: z.string(),
    resolution: z.enum(["keep_a", "keep_b", "keep_tbc"]),
    keepFindingId: z.string().optional(),
    supersededFindingId: z.string().optional(),
    // Which two statements "leave it open" was said about, so that a different
    // disagreement on the same topic still shows up later.
    findingIds: z.array(z.string()).max(2).optional(),
    note: z.string().optional(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("toggle_checklist"),
    itemId: z.string(),
    checked: z.boolean(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("add_checklist_item"),
    itemId: z.string(),
    label: z.string(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("client_confirm_answer"),
    decision: z.string(),
    answerText: z.string(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("ask_client"),
    decision: z.string(),
    include: z.boolean(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("route_to_call"),
    decision: z.string(),
    direct: z.boolean(),
    createdAt: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("visual_trait_mark"),
    sketchId: z.string(),
    traitId: z.string(),
    stance: z.enum(["like", "dislike", "neutral"]),
    actor: z.enum(["client", "freelancer"]),
    createdAt: z.string(),
  }),
]);
export type Choice = z.infer<typeof ChoiceSchema>;

export const ClientLinkSchema = z.object({
  id: z.string(),
  tokenPreview: z.string(),
  tokenHash: z.string(),
  questionDecisions: z.array(z.string()).max(5),
  includeSketches: z.boolean(),
  createdAt: z.string(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  submittedAt: z.string().nullable(),
  clientNote: z.string().optional(),
  /** Collects the answers and deletes the link. Links from before the server have none. */
  ownerKey: z.string().optional(),
  /** Topics asked together with another one: { asked: also covered }. */
  joined: z.record(z.string(), z.string()).optional(),
});
export type ClientLink = z.infer<typeof ClientLinkSchema>;

export const BriefNoteSchema = z.object({
  id: z.string(),
  targetDecisionId: z.string().optional(),
  text: z.string(),
  createdAt: z.string(),
});
export type BriefNote = z.infer<typeof BriefNoteSchema>;

export const BriefSectionSchema = z.object({
  id: z.string(),
  heading: z.string(),
  body: z.string(),
});
export type BriefSection = z.infer<typeof BriefSectionSchema>;

/** How a brief looks when it is saved as a PDF. */
export const PaperStyleSchema = z.object({
  template: z.enum(["classic", "cream", "midnight", "cover", "panel", "letter"]),
  accent: z.enum(["gold", "navy", "green", "wine", "charcoal"]),
  background: z.enum(["plain", "dots", "grid", "glow"]),
  quotes: z.boolean(),
  checklist: z.boolean(),
  signatures: z.boolean(),
  /** The client's messages at the end. */
  wording: z.boolean(),
});
export type PaperStyle = z.infer<typeof PaperStyleSchema>;

export const ProjectSchema = z.object({
  id: z.string(),
  title: z.string(),
  clientName: z.string().optional(),
  preparedBy: z.string().optional(),
  isDesignWork: z.boolean().default(true),
  isSample: z.boolean().default(false),
  sampleLabel: z.string().optional(),
  briefSummary: z.string().optional(),
  /** Bold, italic and bullets of single lines. Used only while the words still match the line. */
  lineFormats: z.record(z.string(), z.string().max(8000)).optional(),
  briefSections: z.array(BriefSectionSchema).optional(),
  paperStyle: PaperStyleSchema.optional(),
  briefNotes: z.array(BriefNoteSchema).optional(), // kept optional for storage backwards-compat
  messages: z.array(MessageSchema),
  findings: z.array(StoredFindingSchema),
  choices: z.array(ChoiceSchema),
  customDecisions: z.array(CustomDecisionSchema),
  clientLinks: z.array(ClientLinkSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const WorkspaceStoreSchema = z.object({
  version: z.literal(1),
  activeProjectId: z.string().nullable(),
  projects: z.array(ProjectSchema),
});
export type WorkspaceStore = z.infer<typeof WorkspaceStoreSchema>;

export type SourceAttribution =
  | "Quoted from the request"
  | "Confirmed by the client"
  | "Added by you"
  | "Edited by you";

export type EffectiveStatus = "confirmed" | "unclear" | "missing" | "ruled_out";

export interface EvaluatedFinding {
  finding: StoredFinding;
  outcome: RuleOutcome;
  firedRule: number; // 1..6
  ruleReason: string;
  removed: boolean;
  superseded: boolean;
  isVagueHit: boolean;
  isNegated: boolean;
  isTentative: boolean;
}

export interface ConflictRecord {
  id: string;
  decision: string;
  decisionTitle: string;
  kind: "numeric" | "semantic";
  /** Both can be true, but not together: a launch before the photos arrive. */
  acrossTopics: boolean;
  findingA: StoredFinding;
  findingB: StoredFinding;
  summary: string;
  resolved: boolean;
  resolution?: "keep_a" | "keep_b" | "keep_tbc";
  resolutionNote?: string;
}

export interface DecisionView {
  id: string;
  title: string;
  /** The question as put to the freelancer while checking. */
  ask: string;
  why: string;
  quickAnswers: string[];
  /** The same one-tap answers, worded for the client. */
  clientAnswers: string[];
  priority: Priority;
  isCustom: boolean;
  isFollowUp: boolean;
  triggeredBy?: string;
  preparedQuestion: string;
  status: EffectiveStatus;
  sourceBadge: SourceAttribution | null;
  findings: EvaluatedFinding[];
  activeFindings: EvaluatedFinding[];
  briefLine: string;
  editedText: string | null;
  originalQuote: string | null;
  /** Every distinct quote behind the current line, not only the first one. */
  quotes: string[];
  /** Vague or tentative mentions that a settled line does not cover. */
  alsoUnclear: string[];
  /** True once the freelancer or the client answered this in their own words. */
  answeredByPerson: boolean;
  /** The freelancer chose to put this question to the client. */
  queuedForClient: boolean;
  conflict: ConflictRecord | null;
  reasonSummary: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
  status: EffectiveStatus | "custom";
  sourceNote: string;
}

export interface VagueHighlight {
  messageId: string;
  line: number;
  startOffset: number;
  endOffset: number;
  word: string;
}

export interface DerivedProject {
  decisions: DecisionView[];
  conflicts: ConflictRecord[];
  openConflicts: ConflictRecord[];
  counts: {
    confirmed: number;
    unclear: number;
    missing: number;
    ruledOut: number;
    conflicts: number;
    highOpen: number;
  };
  readyToQuote: boolean;
  readinessLabel: string;
  readinessBlockers: DecisionView[];
  topQuestions: Array<{
    decision: string;
    title: string;
    priority: Priority;
    question: string;
    basis: string;
  }>;
  /** Every open question, most important first. */
  openQuestions: Array<{
    decision: string;
    title: string;
    priority: Priority;
    question: string;
    basis: string;
  }>;
  exclusions: Array<{
    decision: string;
    title: string;
    quote: string;
    line: number;
    messageLabel: string;
    byYou: boolean;
  }>;
  checklist: ChecklistItem[];
  vagueHighlights: VagueHighlight[];
  visualTraits: {
    liked: Array<{ sketchId: string; sketchName: string; traitId: string; label: string }>;
    disliked: Array<{ sketchId: string; sketchName: string; traitId: string; label: string }>;
  };
}
