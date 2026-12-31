import { FindingInput } from "./schema";
import {
  clauseText,
  findVagueWordsInText,
  phraseIsTentative,
  phrasePolarity,
  splitLines,
} from "./rules";
import { MONTH, normalizeForMatch } from "./text";

interface PatternSpec {
  decision: string;
  regex: RegExp;
}

const DAY_MONTH = `\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+\\d{4})?`;
const MONTH_DAY = `${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?`;
const NUMERIC_DATE = "\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}";
const WEEKDAY =
  "(?:next\\s+|this\\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)";
const SUPPLIES =
  "(?:text|copy|content|photos?|images?|pictures?|prices?|logos?|videos?|menu)";

/** One to four words between the commas of a list. */
const PAGE_NAME = "[a-z][a-z&'-]*(?: (?!(?:is|are|we|which|that|would|should)\\b)[a-z&'-]+){0,3}";

const EXTRACTION_PATTERNS: PatternSpec[] = [
  // What is being made
  {
    decision: "deliverable",
    regex:
      /\b(?:e-?commerce\s+(?:store|site|website)|online\s+(?:store|shop)|web\s+app(?:lication)?|landing\s+page|portfolio\s+(?:site|website)|(?:clinic|restaurant|school|business|company|personal)\s+website|website\s+redesign|web\s?site|mobile\s+app|(?:android|ios|iphone)\s+app|dashboard|brand\s+(?:refresh|identity)|re-?branding|redesign|logo\s+design|packaging\s+design|social\s+media\s+posts?|pitch\s+deck)\b/gi,
  },
  {
    // "a logo" counts only when it is asked for, not when the client has one.
    decision: "deliverable",
    regex:
      /(?<=\b(?:need|want|design|create|make|redesign|looking\s+for)(?:ing)?\s+(?:(?:a|an|our|the|my|some|new|for|me|us)\s+){0,3})(?:logo|packaging|brochure|flyer|poster|banner|business\s+cards?|menu\s+card|illustrations?|app|video)\b/gi,
  },
  // Pages or parts
  {
    decision: "pages",
    regex:
      /\b(?:\d+\s*(?:-|–|to)\s*)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s*(?:pages?|screens?|sections?)\b(?!\s+(?:per|each|(?:for\s+)?(?:each|every)|for\s+(?:the|my|our)?\s*\w+\s+each)\b)(?:\s*[:(]\s*[a-z][\w ]*(?:,\s*(?:and\s+)?[a-z][\w ]*)+)?|\b(?:single[\s-]page|one[\s-]pager|(?:contact|pricing|gallery|booking|about|services)\s+page)\b/gi,
  },
  {
    // A list of page names: after "pages ...:", or starting with "Home".
    decision: "pages",
    regex: new RegExp(
      `(?<=\\bpages?\\b[^.;!?:\\n]{0,30}:\\s*)${PAGE_NAME}(?:\\s*,\\s*${PAGE_NAME})+|\\bhome(?:\\s*page)?(?:\\s*,\\s*${PAGE_NAME})+`,
      "gi"
    ),
  },
  // Features. Turned-down ones are still found, and then marked as ruled out.
  {
    decision: "features",
    regex:
      /\b(?:online\s+booking|appointment\s+booking|(?:book|reserve)\s+(?:an?\s+|their\s+)?(?:appointments?|tables?|slots?|visits?|class(?:es)?|rooms?)(?:\s+online)?|order\s+online|booking\s+system|booking(?!\s+page)|online\s+payments?|payment\s+gateway|payments?(?!\s+(?:terms|by))|whatsapp\s+(?:button|chat|link|confirmations?|messages?|notifications?|reminders?)|live\s+chat|chatbot|contact\s+form|(?:inquiry|enquiry|lead|request)\s+form|blog(?:\s*\/\s*cms)?|cms|admin\s+panel|user\s+(?:login|accounts?)|customer\s+login|login|patient\s+portal|live\s+calendar|product\s+catalog(?:ue)?|shopping\s+cart|checkout|reviews?\s+section|testimonials|newsletter(?:\s+sign[\s-]?up)?|multi-?\s?language|(?:search\s+(?:bar|box|function)|product\s+search)|(?:google\s+)?maps?|(?:photo\s+)?gallery(?!\s+page))\b/gi,
  },
  {
    decision: "booking_mode",
    regex:
      /\b(?:simple\s+(?:request|inquiry|enquiry)\s+form|live\s+calendar(?:\s+with\s+time\s+slots)?|time[\s-]slot\s+picker|calendar\s+sync)\b/gi,
  },
  {
    decision: "shop_payment_delivery",
    regex:
      /\b(?:upi\s+and\s+cards?|razorpay|stripe|cash\s+on\s+delivery|pan[\s-]india\s+shipping|local\s+delivery|same[\s-]day\s+delivery|shipping\s+rates?|cod)\b/gi,
  },
  // Deadline
  {
    decision: "deadline",
    regex: new RegExp(
      `\\b(?:before\\s+(?:the\\s+)?end\\s+of\\s+(?:next\\s+|this\\s+|the\\s+)?month|end\\s+of\\s+(?:the\\s+|next\\s+|this\\s+)?month|month[\\s-]end|launch(?:ing)?\\s+(?:by\\s+|on\\s+|before\\s+)?(?:next\\s+week|next\\s+month|${WEEKDAY}|tomorrow|end\\s+of\\s+month|${DAY_MONTH}|${MONTH_DAY}|${NUMERIC_DATE})|this\\s+week|next\\s+week|next\\s+month|(?:by|before)\\s+(?:${WEEKDAY}|tomorrow|${MONTH}(?!\\s+\\d))|(?:in|within)\\s+(?:\\d+|a|one|two|three|four|five|six|eight|ten)\\s*(?:days?|weeks?|months?)|quickly|asap|soon|urgently|urgent|jaldi|${DAY_MONTH}|${MONTH_DAY}|${NUMERIC_DATE})\\b`,
      "gi"
    ),
  },
  // Who supplies content
  {
    decision: "content_owner",
    regex: new RegExp(
      `\\b(?:(?:we|client|i|dr\\.?\\s*\\w+|my\\s+\\w+|our\\s+\\w+|marketing\\s+team)(?:'ll|\\s+(?:will|can))\\s+(?:send|share|provide|supply|give(?:\\s+you)?)\\s+(?:you\\s+)?(?:all\\s+|the\\s+|our\\s+)*(?:final\\s+|product\\s+)?${SUPPLIES}(?:\\s*(?:,|and|&)\\s*${SUPPLIES})*(?:\\s+by\\s+[a-z0-9]+(?:\\s+[a-z0-9]+)?)?|waiting\\s+(?:on|for)\\s+(?:the\\s+)?${SUPPLIES}(?:\\s+(?:next\\s+month|next\\s+week|till\\s+[a-z0-9]+(?:\\s+[a-z0-9]+)?))?|(?:you|please)\\s+write\\s+the\\s+(?:copy|text|content)|copywriting\\s+included)\\b`,
      "gi"
    ),
  },
  // What counts as finished
  {
    decision: "definition_of_done",
    regex:
      /\b(?:(?:done|finished|complete)\s+when\s+[^.,;]+|live\s+on\s+our\s+domain\s+and\s+tested\s+on\s+mobile|passes\s+mobile\s+speed\s+check|test\s+booking\s+works)\b/gi,
  },
  // Goal and audience
  {
    decision: "goal_audience",
    regex:
      /\b(?:for\s+(?:local\s+|young\s+|small\s+)?(?:families|patients|customers|founders|businesses|students|parents|b2b\s+buyers|shoppers|clinics|tourists)[^.,;?!]*|goal\s+is\s+[^.,;?!]+|so\s+(?:that\s+)?(?:people|visitors|patients|customers)\s+can\s+[^.,;?!]+|lead\s+generation|more\s+(?:bookings|sales|customers|enquiries)|direct\s+orders)\b/gi,
  },
  // Look and feel
  {
    decision: "look_and_feel",
    regex:
      /\b(?:calm\s+and\s+trustworthy|warm\s+editorial|bold\s+dark|modern|simple(?!\s+(?:request|inquiry|enquiry)\s+form)|clean|professional|minimal(?:ist)?|sleek|premium|fresh|cool|attractive|user-friendly|intuitive|polished|stunning|elegant|playful|luxurious)\b/gi,
  },
  {
    // A comparison needs a capitalised name, so this one is case-sensitive.
    decision: "look_and_feel",
    regex:
      /(?<!\b(?:[Ww]ould|'d)\s+)\b(?:[Ll]ike|[Ss]imilar\s+to|[Ii]nspired\s+by)\s+[A-Z][A-Za-z0-9.]*[A-Za-z0-9]/g,
  },
  // Budget
  {
    decision: "budget",
    regex:
      /(?:\b(?:around|roughly|approx\.?|approximately|about|under|up\s+to|max(?:imum)?)\s+)?(?:(?:\b(?:rs\.?|inr|usd|eur)\s*|[₹$€£]\s*)\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s*(?:k|l|lakhs?|lacs?|cr|crores?|thousand)\b)?(?:\s*(?:to|–|-)\s*(?:\b(?:rs\.?|inr|usd|eur)\s*|[₹$€£]\s*)?\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s*(?:k|l|lakhs?|lacs?|cr|crores?|thousand)\b)?)?|\b\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s*k)?\s*(?:to|–|-)\s*\d(?:[\d,]*\d)?(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?|thousand)\b|\b\d(?:[\d,]*\d)?(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?|thousand)\b)(?!\s*(?:visitors?|users?|followers?|views?|customers?|products?|orders?|items?|subscribers?|words?|people|students?|patients?|rows?|records?))/gi,
  },
  {
    // "60000 rupees": the currency comes after the number.
    decision: "budget",
    regex:
      /\b\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s*(?:to|–|-)\s*\d(?:[\d,]*\d)?(?:\.\d+)?)?\s*(?:rupees?|rs\b|inr\b|dollars?|usd\b|euros?|eur\b|pounds?|gbp\b)/gi,
  },
  {
    // "Budget is 60000": no currency, but the sentence says what it is.
    decision: "budget",
    regex:
      /(?<=\b(?:budget|spend)\b[^\d.;!?]{0,25})(?!(?:19|20)\d\d\b)\d{1,3}(?:,\d{2,3})+\b|(?<=\b(?:budget|spend)\b[^\d.;!?]{0,25})(?!(?:19|20)\d\d\b)\d{4,}\b/gi,
  },
  // Hosting and accounts
  {
    decision: "hosting_accounts",
    regex:
      /\b(?:already\s+have\s+(?:a\s+|our\s+|my\s+)?(?:domain(?:\s+(?:and|&)\s+hosting)?|hosting)(?:\s+on\s+[A-Za-z]+)?|domain\s+on\s+(?:godaddy|namecheap|cloudflare|hostinger|bigrock)|hosting\s+on\s+(?:vercel|netlify|hostinger|aws|godaddy)|need\s+(?:a\s+)?(?:hosting(?:\s+setup)?|domain)|no\s+(?:domain|hosting)(?:\s+yet)?)\b/gi,
  },
  // Who approves
  {
    decision: "approver",
    regex:
      /(?:\b(?:Dr|Mr|Mrs|Ms)\.?\s+)?\b(?:[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?|I|[Mm]y\s+(?:co-?founder|partner|director|boss|manager|wife|husband))\s+(?:(?:will|must|has\s+to)\s+)?(?:(?:handles?|gives?|does|do)\s+(?:the\s+)?)?(?:final\s+)?approv(?:e|es|al|als)\b(?:\s+(?:everything|it|the\s+work|the\s+design))?/g,
  },
  {
    // "The final yes is from my father, Dr. Rao", "Asha decides everything".
    decision: "approver",
    regex:
      /\bfinal\s+(?:yes|say|word|ok(?:ay)?|approval|decision|call)\s+(?:is|comes|will\s+(?:be|come))\s+(?:from\s+|by\s+|with\s+)?[^.,;!?]+(?:,\s*(?:Dr|Mr|Mrs|Ms)\.?\s+[A-Z][a-z]+)?|(?:\b(?:Dr|Mr|Mrs|Ms)\.?\s+)?\b(?:[A-Z][a-z]+|[Mm]y\s+\w+)\s+(?:decides(?:\s+(?:everything|it\s+all))?|has\s+the\s+final\s+(?:say|word)|signs\s+(?:it\s+)?off)\b/g,
  },
  // Support afterwards
  {
    decision: "post_launch_support",
    regex:
      /\b(?:look\s+after|maintain|take\s+care\s+of)\s+(?:it|the\s+(?:site|website|app))(?:\s+for\s+(?:\w+\s+)?(?:weeks?|months?|years?))?\b/gi,
  },
  {
    decision: "post_launch_support",
    regex:
      /\b(?:(?:\d+|one|two|three|six|twelve)\s*(?:days?|months?|years?)\s+(?:of\s+)?(?:free\s+)?(?:support|maintenance)|(?:monthly|yearly|ongoing)\s+(?:maintenance|support)|no\s+ongoing\s+support|handover\s+training|self-edit\s+training)\b/gi,
  },
];

/** Amounts in sentences like these are prices or fees, not the budget. */
const PRICE_CONTEXT =
  /\b(?:shipping|delivery|flat|per|each|priced?|prices?|charges?|charged|mrp|costs?|fees?|sell(?:s|ing)?|sold|tickets?|earn(?:s|ed|ing)?|revenue|turnover|income|salar(?:y|ies)|rent|profits?|below|above)\b/i;
/** Unless the sentence is about paying for this work. */
const WORK_CONTEXT =
  /\b(?:budget|spend|pay\s+you|your\s+(?:fee|charges?|price)|(?:website|site|app|logo|project|work|design|it|this|everything)\s+(?:should|must|can|could|may|will|to|cannot|can't)\s+(?:not\s+)?cost)\b/i;

/** True for "a consultation costs ₹500": an amount, but not what the work may cost. */
export function isPriceNotBudget(line: string, start: number, end: number): boolean {
  const around = clauseText(line, start, end);
  return PRICE_CONTEXT.test(around) && !WORK_CONTEXT.test(around);
}

const MATERIAL = /\b(?:photographers?|photo\s?shoot|photos?|pictures?|images?|text|content)\b/i;
const ARRIVES =
  /\b(?:photographers?|photo\s?shoot|com(?:e|es|ing)|arriv\w+|send(?:ing)?|sent|share|waiting|get|got|ready|available|aayeg[ai]|aayenge|bhej\w*|milenge|varum|anupp\w*)\b/i;
const ABOUT_THE_WORK = /\b(?:need|want|launch\w*|live|web\s?site|site|app|deadline|finish\w*|deliver\w*)\b/i;

/**
 * "The photographer comes next month" dates the photos, not the work. Returns
 * the words that say so, from the material to the date.
 */
export function materialDate(line: string, start: number, end: number): { start: number; end: number } | null {
  const around = clauseText(line, start, end);
  const material = MATERIAL.exec(around);
  if (!material || !ARRIVES.test(around) || ABOUT_THE_WORK.test(around)) return null;
  const at = line.indexOf(around) + material.index;
  return { start: Math.min(at, start), end: Math.max(at + material[0].length, end) };
}

/** A finding plus where it starts, so repeated phrases stay apart. */
export type LocatedFinding = FindingInput & { start: number };

interface RawFinding extends LocatedFinding {
  end: number;
}

/**
 * Finds phrases with fixed patterns, so the whole app works without an AI key.
 * Its output passes through the same shape check and the same six rules that
 * AI findings will. It never decides whether something is confirmed.
 */
export function extractFindingsLocally(rawText: string): LocatedFinding[] {
  const results: RawFinding[] = [];

  splitLines(rawText).forEach((lineText, idx) => {
    if (!lineText.trim()) return;
    const line = normalizeForMatch(lineText);
    const onLine: RawFinding[] = [];

    for (const spec of EXTRACTION_PATTERNS) {
      const rx = new RegExp(spec.regex.source, spec.regex.flags);
      for (const m of line.matchAll(rx)) {
        const lead = m[0].length - m[0].trimStart().length;
        const start = m.index + lead;
        const end = start + m[0].trim().length;
        if (end <= start) continue;
        if (spec.decision === "budget" && isPriceNotBudget(line, start, end)) continue;
        // Keep the longest reading when two overlap on the same topic.
        const clash = onLine.findIndex(
          (r) => r.decision === spec.decision && start < r.end && end > r.start
        );
        if (clash >= 0) {
          if (onLine[clash].end - onLine[clash].start >= end - start) continue;
          onLine.splice(clash, 1);
        }

        const quote = lineText.slice(start, end);
        const polarity = phrasePolarity(lineText, start, end);
        const vague =
          polarity === "maybe_negated" ||
          phraseIsTentative(lineText, start, end) ||
          findVagueWordsInText(quote).length > 0;
        onLine.push({
          line: idx + 1,
          quote,
          decision: spec.decision,
          reading: polarity === "negated" ? "ruled_out" : vague ? "vague" : "stated",
          label: quote,
          start,
          end,
        });
      }
    }

    // "Photos by 5 Jan" says when content arrives. It is not a second deadline.
    const content = onLine.filter((r) => r.decision === "content_owner");
    for (const r of onLine) {
      if (r.decision !== "deadline" || content.some((c) => r.start >= c.start && r.end <= c.end)) continue;
      const about = materialDate(line, r.start, r.end);
      if (!about) continue;
      const quote = lineText.slice(about.start, about.end);
      Object.assign(r, { ...about, quote, label: quote, decision: "content_owner", reading: "vague" });
    }
    // "Gallery" in a list of pages is a page, not a feature.
    const lists = onLine.filter((r) => r.decision === "pages" && r.quote.includes(","));
    results.push(
      ...onLine
        .filter(
          (r) =>
            r.decision !== "deadline" ||
            !content.some((c) => r.start >= c.start && r.end <= c.end)
        )
        .filter(
          (r) =>
            r.decision !== "features" ||
            !lists.some((l) => r.start >= l.start && r.end <= l.end)
        )
        .sort((a, b) => a.start - b.start)
    );
  });

  return results.map(({ line, quote, decision, reading, label, start }) => ({
    line,
    quote,
    decision,
    reading,
    label,
    start,
  }));
}
