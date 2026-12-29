import { BuiltInDecisionId, Priority } from "./schema";

export interface DecisionDefinition {
  id: BuiltInDecisionId;
  title: string;
  priority: Priority;
  designPriority?: Priority;
  question: string;
  briefFallback: string;
  isFollowUp?: boolean;
  triggeredBy?: string;
}

export const FIXED_DECISIONS: DecisionDefinition[] = [
  {
    id: "deliverable",
    title: "What is being made",
    priority: "high",
    question: "What exactly are we building (website, web app, landing page, or redesign)?",
    briefFallback: "To be confirmed",
  },
  {
    id: "pages",
    title: "Pages or parts",
    priority: "high",
    question: "Which pages or sections do you need?",
    briefFallback: "To be confirmed",
  },
  {
    id: "features",
    title: "Features",
    priority: "high",
    question: "What should visitors be able to do, such as contact you, book, or pay?",
    briefFallback: "To be confirmed",
  },
  {
    id: "deadline",
    title: "Deadline",
    priority: "high",
    question: "What date do you need this live by?",
    briefFallback: "To be confirmed",
  },
  {
    id: "content_owner",
    title: "Who supplies content",
    priority: "high",
    question: "Who will provide the text and images, and by when?",
    briefFallback: "To be confirmed",
  },
  {
    id: "definition_of_done",
    title: "What counts as finished",
    priority: "high",
    question: "What must be working for you to call this project finished?",
    briefFallback: "To be confirmed",
  },
  {
    id: "goal_audience",
    title: "Goal and audience",
    priority: "medium",
    question: "Who is the main audience, and what action matters most when they visit?",
    briefFallback: "To be confirmed",
  },
  {
    id: "look_and_feel",
    title: "Look and feel",
    priority: "medium",
    designPriority: "high",
    question: "What should it feel like visually, or which traits do you want to keep or avoid?",
    briefFallback: "To be confirmed",
  },
  {
    id: "budget",
    title: "Budget",
    priority: "medium",
    question: "What budget range are you working within?",
    briefFallback: "To be confirmed",
  },
  {
    id: "hosting_accounts",
    title: "Hosting and accounts",
    priority: "medium",
    question: "Do you already have a domain and hosting, or should we set those up?",
    briefFallback: "To be confirmed",
  },
  {
    id: "approver",
    title: "Who approves",
    priority: "medium",
    question: "Who has the final say to review and approve milestones?",
    briefFallback: "To be confirmed",
  },
  {
    id: "post_launch_support",
    title: "Support after launch",
    priority: "low",
    question: "Do you need ongoing edits, maintenance, or handover training after launch?",
    briefFallback: "To be confirmed",
  },
  {
    id: "booking_mode",
    title: "Booking mode",
    priority: "high",
    isFollowUp: true,
    triggeredBy: "booking",
    question: "Should booking be a simple request form or a live calendar with time slots?",
    briefFallback: "To be confirmed",
  },
  {
    id: "shop_payment_delivery",
    title: "Payment and delivery",
    priority: "high",
    isFollowUp: true,
    triggeredBy: "shop",
    question: "Which payment methods and delivery/shipping rules should the store support?",
    briefFallback: "To be confirmed",
  },
];

export const VAGUE_WORDS = [
  "modern",
  "simple",
  "clean",
  "professional",
  "minimal",
  "minimalist",
  "minimalistic",
  "sleek",
  "premium",
  "nice",
  "good",
  "great",
  "fresh",
  "cool",
  "attractive",
  "user-friendly",
  "intuitive",
  "fast",
  "quick",
  "quickly",
  "asap",
  "soon",
  "urgent",
  "urgently",
  "early",
  "affordable",
  "reasonable",
  "cheap",
  "complete",
  "full",
  "everything",
  "scalable",
  "robust",
  "seamless",
  "flexible",
  "smooth",
  "responsive",
  "stunning",
  "polished",
  "high quality",
  "best",
  "standard",
  "basic",
  "a few",
  "several",
  "some",
  "around",
  "roughly",
  "approx",
  "approximately",
  "tbd",
  "jaldi",
] as const;

export const NEGATIVE_PATTERNS = [
  /\bdon'?t\s+(need|want|require|include)\b/i,
  /\bdo\s+not\s+(need|want|require|include)\b/i,
  /\bno\s+(need\s+for|online|payments?|booking|blog|cms|app|login|e-?commerce|store|shop)\b/i,
  /\bwithout\s+/i,
  /\bnot\s+needed\b/i,
  /\bnot\s+required\b/i,
  /\bnot\s+now\b/i,
  /\bskip\s+/i,
  /\bexclude\s+/i,
  /\bexcluding\s+/i,
  /\bavoid\s+/i,
  /\bnone\s+of\b/i,
  /\bwon'?t\s+need\b/i,
  /\bnahi\b/i,
  /\bmat\b/i,
];

export const TENTATIVE_PATTERNS = [
  /\bmaybe\b/i,
  /\bperhaps\b/i,
  /\bpossibly\b/i,
  /\bprobably\b/i,
  /\bmight\b/i,
  /\bcould\b/i,
  /\bhoping\s+to\b/i,
  /\bthinking\s+(of|about)\b/i,
  /\bif\s+possible\b/i,
  /\blater\b/i,
  /\bphase\s*2\b/i,
  /\beventually\b/i,
  /\bnot\s+sure\b/i,
  /\bunsure\b/i,
  /\bprobably\b/i,
  /\bwish\b/i,
  /\bprefer\s+if\b/i,
  /\blike\s+[A-Z][\w.]*/i, // "like Swiggy", "like Practo", "like Apple"
  /\bsimilar\s+to\b/i,
  /\binspired\s+by\b/i,
  /\bkind\s+of\b/i,
  /\bsort\s+of\b/i,
  /\bmaybe\b/i,
  /\btentative\b/i,
  /\bwaiting\s+(?:on|for)\b/i,
  /\?/,
];

export const PRIORITY_RANK: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function getDecisionDef(id: string): DecisionDefinition | undefined {
  return FIXED_DECISIONS.find((d) => d.id === id);
}

export function getEffectivePriority(
  def: DecisionDefinition,
  isDesignWork: boolean
): Priority {
  if (isDesignWork && def.designPriority) {
    return def.designPriority;
  }
  return def.priority;
}
