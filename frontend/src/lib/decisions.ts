import { BuiltInDecisionId, Priority } from "./schema";

export interface DecisionDefinition {
  id: BuiltInDecisionId;
  title: string;
  priority: Priority;
  designPriority?: Priority;
  question: string;
  briefFallback: string;
  /** The same decision, asked to the freelancer while checking. */
  ask: string;
  /** Plain reason shown beside the question, so newcomers know why it matters. */
  why: string;
  /**
   * One-tap answers; people can edit them before saving. A pair holds the
   * client's wording and the freelancer's, where "I" would be ambiguous.
   */
  quickAnswers?: Array<string | [client: string, freelancer: string]>;
  isFollowUp?: boolean;
  triggeredBy?: string;
}

export const FIXED_DECISIONS: DecisionDefinition[] = [
  {
    id: "deliverable",
    title: "What is being made",
    priority: "high",
    question: "What exactly should we make: a website, an app, a logo, or something else?",
    briefFallback: "To be confirmed",
    ask: "What are you making?",
    why: "Everything else in the quote depends on this.",
    quickAnswers: ["A new website", ["A redesign of my current site", "A redesign of the current site"], "A mobile app", "A logo"],
  },
  {
    id: "pages",
    title: "Pages or parts",
    priority: "high",
    question: "Which pages or parts do you need?",
    briefFallback: "To be confirmed",
    ask: "Which pages or parts does it need?",
    why: "More pages means more work, so this changes the price.",
    quickAnswers: ["A single page", "Home, About, Services and Contact"],
  },
  {
    id: "features",
    title: "Features",
    priority: "high",
    question: "What should people be able to do with it, such as contact you, book, or pay?",
    briefFallback: "To be confirmed",
    ask: "What should it be able to do?",
    why: "Each feature adds time and cost.",
    quickAnswers: ["A contact form", "Online booking", "Online payments", "Nothing special, just information"],
  },
  {
    id: "deadline",
    title: "Deadline",
    priority: "high",
    question: "What date do you need this ready by?",
    briefFallback: "To be confirmed",
    ask: "When does it have to be ready?",
    why: "You need a real date before you can promise one.",
  },
  {
    id: "content_owner",
    title: "Who supplies content",
    priority: "high",
    question: "Who will provide the text and images, and by when?",
    briefFallback: "To be confirmed",
    ask: "Who supplies the text and photos?",
    why: "Late text and photos are a common cause of delay.",
    quickAnswers: [
      ["I will send all text and photos", "The client sends all text and photos"],
      ["Please write the text for me", "I write the text"],
      ["I have photos but need help with the text", "The client sends photos, I write the text"],
    ],
  },
  {
    id: "definition_of_done",
    title: "What counts as finished",
    priority: "high",
    question: "What must be working for you to call this project finished?",
    briefFallback: "To be confirmed",
    ask: "What counts as finished?",
    why: "This stops a finished job from growing.",
    quickAnswers: [
      "When it is live and works on phones",
      ["When I have approved every page", "When the client has approved every page"],
    ],
  },
  {
    id: "goal_audience",
    title: "Goal and audience",
    priority: "medium",
    question: "Who is the main audience, and what action matters most when they visit?",
    briefFallback: "To be confirmed",
    ask: "Who is it for, and what should they do?",
    why: "It decides what the work should lead people to do.",
  },
  {
    id: "look_and_feel",
    title: "Look and feel",
    priority: "medium",
    designPriority: "high",
    question: "How should it look and feel? A website or design you like is a great example.",
    briefFallback: "To be confirmed",
    ask: "How should it look and feel?",
    why: "Words like modern mean different things to different people.",
  },
  {
    id: "budget",
    title: "Budget",
    priority: "medium",
    question: "What budget range are you working within?",
    briefFallback: "To be confirmed",
    ask: "What is the budget?",
    why: "It tells you what is realistic to offer.",
  },
  {
    id: "hosting_accounts",
    title: "Hosting and accounts",
    priority: "medium",
    question: "Do you already have a domain and hosting, or should we set those up?",
    briefFallback: "To be confirmed",
    ask: "Is there a web address and hosting already?",
    why: "Setting these up takes time and may cost extra.",
    quickAnswers: [
      ["I already have both", "The client already has both"],
      ["I have a web address but no hosting", "The client has a web address but no hosting"],
      ["Please set these up for me", "I set both up"],
    ],
  },
  {
    id: "approver",
    title: "Who approves",
    priority: "medium",
    question: "Who has the final say and approves the work?",
    briefFallback: "To be confirmed",
    ask: "Who has the final say?",
    why: "One clear yes saves rounds of changes.",
    quickAnswers: [
      ["I will approve it", "The client approves it"],
      ["My business partner and I together", "The client and their partner together"],
    ],
  },
  {
    id: "post_launch_support",
    title: "Support after launch",
    priority: "low",
    question: "After it is finished, do you need ongoing changes, upkeep, or a short training session?",
    briefFallback: "To be confirmed",
    ask: "Is support needed afterwards?",
    why: "Support is extra work, so agree on it early.",
    quickAnswers: [
      ["Yes, please include upkeep", "Upkeep is included"],
      ["Just hand it over with a short training", "Handover with a short training"],
    ],
  },
  {
    id: "booking_mode",
    title: "How booking works",
    priority: "high",
    isFollowUp: true,
    triggeredBy: "booking",
    question: "Should booking be a simple request form, or a live calendar with time slots?",
    briefFallback: "To be confirmed",
    ask: "How should booking work?",
    why: "A live calendar is much more work than a form.",
    quickAnswers: ["A simple request form", "A live calendar with time slots"],
  },
  {
    id: "shop_payment_delivery",
    title: "Payment and delivery",
    priority: "high",
    isFollowUp: true,
    triggeredBy: "shop",
    question: "How will customers pay, and how will orders be delivered?",
    briefFallback: "To be confirmed",
    ask: "How will customers pay and get their orders?",
    why: "Payments and delivery rules shape the whole shop.",
    quickAnswers: ["UPI and cards", "Cash on delivery"],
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

/**
 * Wording that turns down whatever comes AFTER it: "we don't need X, Y or Z".
 * Matched against text whose curly quotes were already straightened.
 */
export const LEADING_NEGATIONS = [
  /\b(?:do|does|did|would|will|should|need)(?:n'?t|\s+not)\s+(?:really\s+|actually\s+|currently\s+|even\s+)?(?:need|want|require|include|add|have\s+to\s+have|be\s+needing|care\s+(?:for|about))\b/i,
  /\bwon'?t\s+(?:need|want|require|be\s+needing)\b/i,
  /\bno\s+longer\s+(?:need|want|require)\b/i,
  /\bnever\s+(?:need|want|asked\s+for)\b/i,
  /\bnot\s+(?:looking\s+for|interested\s+in|asking\s+for|after|including|adding|keen\s+on)\b/i,
  /\bno\s+(?!(?:problem|rush|hurry|idea|worries|doubt|matter|later|more|less|longer|domain|hosting|one|budget|limit|preference)\b)(?=[a-z])/i,
  /\bwithout\s+/i,
  /\bskip\s+/i,
  /\bleave\s+out\b/i,
  /\bexclud(?:e|es|ing)\s+/i,
  /\bavoid(?:ing)?\s+/i,
  /\bnone\s+of\b/i,
];

/** Wording that turns down whatever comes BEFORE it: "a blog is not needed". */
export const TRAILING_NEGATIONS = [
  /\bnot\s+(?:needed|required|necessary|included|wanted)\b/i,
  /\bnot\s+(?:right\s+)?now\b/i,
  /\bout\s+of\s+scope\b/i,
  /\bnahi(?:n)?\b/i,
  /\bmat\s+(?:karo|dalo|daalo|rakho|lagao)\b/i,
];

/** Where a "not needed" stops and a new, positive wish begins. */
export const CONTRAST_BOUNDARY =
  /(?:[,\s]+)(?:but|just|only|instead|however|rather|though|although|except)\b|,?\s*(?:and\s+)?\b(?:we|i|they|you|it|he|she)(?:'(?:d|ll|re|m|s)|\s+(?:do|also|still|really|only|just|will|would|am|are))*\s+(?:need|want|require|prefer|like|have|should)\b(?!\s+(?:not|no)\b)/gi;

export const POSITIVE_VERB =
  /\b(?:need|want|require|include|add|have|like|build|make|create|design)\b/i;

export const TENTATIVE_PATTERNS = [
  /\bmaybe\b/i,
  /\bperhaps\b/i,
  /\bpossibly\b/i,
  /\bprobably\b/i,
  /\bmight\b/i,
  /\bcould\b/i,
  /\bhoping\s+to\b/i,
  /\bthinking\s+(?:of|about)\b/i,
  /\bif\s+possible\b/i,
  /\blater\b/i,
  /\bphase\s*2\b/i,
  /\beventually\b/i,
  /\bnot\s+sure\b/i,
  /\bunsure\b/i,
  /\bwish\b/i,
  /\bprefer\s+if\b/i,
  // "like Swiggy", but never "I would like a form": the name must be capitalised.
  /(?<!\b(?:[Ww]ould|I'd|[Ww]e'd|[Tt]hey'd)\s+)\b[Ll]ike\s+[A-Z][\w.]*/,
  /\bsimilar\s+to\b/i,
  /\binspired\s+by\b/i,
  /\bkind\s+of\b/i,
  /\bsort\s+of\b/i,
  /\btentative(?:ly)?\b/i,
  /\bwaiting\s+(?:on|for)\b/i,
  /^\W*(?:can|could|should|would|is|are|do|does)\s+(?:we|you|i|it|there)\b/i,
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
