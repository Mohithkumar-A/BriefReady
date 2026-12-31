import {
  CONTRAST_BOUNDARY,
  LEADING_NEGATIONS,
  POSITIVE_VERB,
  TENTATIVE_PATTERNS,
  TRAILING_MAYBE,
  TENTATIVE_FOR,
  NOT_A_DEADLINE,
  DEADLINE_CUE,
  DOUBTFUL_NEGATION,
  TRAILING_NEGATIONS,
  VAGUE_WORDS,
} from "./decisions";
import {
  AIReading,
  EvaluatedFinding,
  FindingInput,
  Message,
  StoredFinding,
  VagueHighlight,
} from "./schema";
import { normalizeForMatch, parseAmount, parseCalendarDate } from "./text";

const NUMBER_WORD_MAP: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  fifteen: "15",
  twenty: "20",
};

export function splitLines(text: string): string[] {
  return text.replace(/\r\n/g, "\n").split("\n");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface LineMatch {
  startOffset: number;
  endOffset: number;
  matched: string;
}

/** Rule 1: every place the quote appears on that exact line as whole words. */
export function findAllOnLine(lineText: string, quote: string): LineMatch[] {
  const cleaned = normalizeForMatch(quote).trim();
  if (!cleaned) return [];
  const line = normalizeForMatch(lineText);
  const startsWord = /[A-Za-z0-9]/.test(cleaned[0]);
  const endsWord = /[A-Za-z0-9]/.test(cleaned[cleaned.length - 1]);
  const rx = new RegExp(
    (startsWord ? "\\b" : "") + escapeRegExp(cleaned) + (endsWord ? "\\b" : ""),
    "gi"
  );
  return Array.from(line.matchAll(rx), (m) => ({
    startOffset: m.index,
    endOffset: m.index + m[0].length,
    matched: lineText.slice(m.index, m.index + m[0].length),
  }));
}

/**
 * Display-label guard (per final1.md Section 6):
 * If the label contains a number, date, amount, or capitalised proper name
 * not present in the quote, drop it and show the quote instead.
 */
export function sanitizeDisplayLabel(
  proposedLabel: string,
  quote: string
): { displayLabel: string; sanitized: boolean } {
  const label = proposedLabel.trim();
  if (!label) return { displayLabel: quote.trim(), sanitized: true };

  const quoteLower = quote.toLowerCase();

  // Check digits / currency amounts / dates
  const numericTokens = label.match(/[\$€£₹]?\d[\d,.kKmM/\-]*/g) ?? [];
  for (const tok of numericTokens) {
    const cleanTok = tok.toLowerCase();
    const numericCore = cleanTok.replace(/[^0-9]/g, "");
    if (!quoteLower.includes(cleanTok) && !quoteLower.includes(numericCore)) {
      return { displayLabel: quote.trim(), sanitized: true };
    }
  }

  // Check month names or weekday names introduced by the AI
  const dateWords =
    label.match(
      /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday|tomorrow|yesterday)\b/gi
    ) ?? [];
  for (const dw of dateWords) {
    if (!quoteLower.includes(dw.toLowerCase())) {
      return { displayLabel: quote.trim(), sanitized: true };
    }
  }

  // Check non-sentence-initial capitalised names (possible hallucinated brands/people)
  const words = label.split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    const raw = words[i].replace(/[^A-Za-z]/g, "");
    if (
      raw.length >= 2 &&
      /^[A-Z][a-z]+$/.test(raw) &&
      !quoteLower.includes(raw.toLowerCase())
    ) {
      return { displayLabel: quote.trim(), sanitized: true };
    }
  }

  return { displayLabel: label, sanitized: false };
}

interface Span {
  start: number;
  end: number;
}

const ABBREVIATION = /\b(?:dr|mr|mrs|ms|rs|st|no|approx|e\.g|i\.e|etc|vs)$/i;

/** The sentence around a position, including the mark that ends it. */
function sentenceAround(line: string, start: number, end: number): Span {
  const isBreak = (i: number): boolean => {
    const ch = line[i];
    if (ch === ";" || ch === "!" || ch === "?" || ch === "\u2014") return true;
    if ((ch === "-" || ch === "\u2013") && line[i - 1] === " " && line[i + 1] === " ") {
      return true;
    }
    if (ch !== ".") return false;
    const next = line[i + 1];
    return (
      (next === undefined || /\s/.test(next)) && !ABBREVIATION.test(line.slice(0, i))
    );
  };
  let s = 0;
  for (let i = start - 1; i >= 0; i--) {
    if (isBreak(i)) {
      s = i + 1;
      break;
    }
  }
  let e = line.length;
  for (let i = end; i < line.length; i++) {
    if (isBreak(i)) {
      e = i + 1;
      break;
    }
  }
  return { start: s, end: e };
}

/** The part of a sentence between commas. "45,000" is not split. */
function commaClause(line: string, start: number, end: number): Span {
  const sentence = sentenceAround(line, start, end);
  const isComma = (i: number) =>
    line[i] === "," && !(/\d/.test(line[i - 1] ?? "") && /\d/.test(line[i + 1] ?? ""));
  let s = sentence.start;
  for (let i = start - 1; i >= sentence.start; i--) {
    if (isComma(i)) {
      s = i + 1;
      break;
    }
  }
  let e = sentence.end;
  for (let i = end; i < sentence.end; i++) {
    if (isComma(i)) {
      e = i;
      break;
    }
  }
  return { start: s, end: e };
}

/** The words of the same clause that come before a position. */
function commaClauseBefore(line: string, start: number): string {
  return line.slice(commaClause(line, start, start).start, start);
}

const CLAUSE_VERB =
  /\b(?:is|are|was|were|will|would|should|can|needs?|has|have|had|please|takes?)\b|:/i;

/**
 * Does wording such as "don't need" or "maybe" still apply to a phrase that
 * comes after it? "direct" when nothing separates them, "or_list" and "list"
 * when the phrase sits in the same list, "broken" when a new statement began.
 */
function reach(
  between: string,
  quoteAndRest: string,
  quote: string
): "direct" | "or_list" | "list" | "broken" {
  const separators = Array.from(between.matchAll(/,|\band\b|&|\+/gi));
  const last = separators[separators.length - 1];
  if (!last) return "direct";
  const sinceSeparator = between.slice(last.index + last[0].length);
  const restOfClause = quoteAndRest.split(",")[0];
  if (CLAUSE_VERB.test(sinceSeparator) || CLAUSE_VERB.test(restOfClause.slice(quote.length))) {
    return "broken";
  }
  if (/^[\d₹$€£]/.test(quote)) return "broken";
  return /\b(?:or|nor)\b/i.test(sinceSeparator + quoteAndRest) ? "or_list" : "list";
}

function segmentAround(line: string, start: number, end: number): Span {
  const sentence = sentenceAround(line, start, end);
  const text = line.slice(sentence.start, sentence.end);
  let s = sentence.start;
  let e = sentence.end;
  for (const m of text.matchAll(CONTRAST_BOUNDARY)) {
    const at = sentence.start + m.index;
    if (at <= start && at > s) s = at;
    if (at >= end && at < e) e = at;
  }
  return { start: s, end: e };
}

export type Polarity = "negated" | "maybe_negated" | "plain";

/**
 * Is this phrase turned down? "We don't need a blog, online booking, or
 * payments" turns down all three; "We don't need booking, just a form" turns
 * down only the first. When a list could be read either way the answer is
 * "maybe_negated", which becomes a question instead of a guess.
 */
export function phrasePolarity(
  rawLine: string,
  start: number,
  end: number
): Polarity {
  const line = normalizeForMatch(rawLine);
  const quote = line.slice(start, end);
  const segment = segmentAround(line, start, end);

  let result: Polarity = "plain";
  for (const rx of LEADING_NEGATIONS) {
    const all = line.slice(segment.start, end).matchAll(new RegExp(rx.source, "gi"));
    for (const m of all) {
      const at = segment.start + m.index;
      if (at === start) return "negated";
      const negEnd = at + m[0].length;
      if (negEnd > start) continue;
      const how = reach(line.slice(negEnd, start), line.slice(start, segment.end), quote);
      if (how === "direct" || how === "or_list") return "negated";
      if (how === "list") result = "maybe_negated";
    }
  }

  const sentence = sentenceAround(line, start, end);
  const before = line.slice(segment.start, start);
  const after = line.slice(end, sentence.end);
  for (const rx of TRAILING_NEGATIONS) {
    const m = rx.exec(after);
    if (!m) continue;
    const between = after.slice(0, m.index);
    if (/^\s*[,(]?\s*(?:but\s+)?(?:(?:is|are|it's|that's)\s+)?(?:really\s+|definitely\s+|also\s+)?$/i.test(between)) {
      return "negated";
    }
    const listOnly = /^(?:\s*(?:,|and|or|&)\s*[\w\s-]{1,30}?)+(?:\s+(?:is|are))?\s*$/i.test(between);
    if (listOnly && !POSITIVE_VERB.test(before)) return "negated";
  }
  if (result === "plain") {
    // Safety net: a "not" just before the phrase that no rule above understood.
    const near = DOUBTFUL_NEGATION.exec(commaClauseBefore(line, start));
    if (near && !POSITIVE_VERB.test(near[0].replace(/\bhave\b/gi, ""))) return "maybe_negated";
  }
  return result;
}

const LEADING_MAYBE =
  /\b(?:maybe|perhaps|possibly|probably|might\s+(?:need|want|add|have)|thinking\s+(?:of|about)|not\s+sure\s+(?:about|if))\b/gi;

/** "Maybe", a question, or a comparison: said, but not settled. */
export function phraseIsTentative(
  rawLine: string,
  start: number,
  end: number
): boolean {
  const line = normalizeForMatch(rawLine);
  const clause = commaClause(line, start, end);
  const text = line.slice(clause.start, clause.end).trim();
  if (TENTATIVE_PATTERNS.some((rx) => rx.test(text))) return true;
  const sentence = sentenceAround(line, start, end);
  if (TRAILING_MAYBE.test(line.slice(end, sentence.end))) return true;

  const segment = segmentAround(line, start, end);
  for (const m of line.slice(segment.start, start).matchAll(LEADING_MAYBE)) {
    const from = segment.start + m.index + m[0].length;
    const how = reach(line.slice(from, start), line.slice(start, segment.end), line.slice(start, end));
    if (how !== "broken") return true;
  }
  return false;
}

/** Topics whose value cannot be "not wanted": no to one amount leaves the amount open. */
const VALUE_TOPICS = new Set(["budget", "deadline", "pages"]);

/** Doubt that depends on the topic, and dates that are not deadlines. */
function unsettledForTopic(
  topic: string,
  rawLine: string,
  start: number,
  end: number,
  said: string | undefined
): boolean {
  const line = normalizeForMatch(rawLine);
  const sentence = sentenceAround(line, start, end);
  const text = line.slice(sentence.start, sentence.end);
  if (TENTATIVE_FOR.some((t) => t.topics.has(topic) && t.patterns.some((rx) => rx.test(text)))) return true;
  if (topic !== "deadline") return false;
  const quote = line.slice(start, end);
  if (!parseCalendarDate(quote)) return false;
  if (NOT_A_DEADLINE.test(text) || !DEADLINE_CUE.test(text)) return true;
  // A year that was already over when the message was written is a slip.
  const year = /\b(20\d\d)\b/.exec(quote)?.[1];
  return Boolean(year && said && Number(year) < Number(said.slice(0, 4)));
}

/** Words written to steer the AI. They are never part of the project. */
const FOR_THE_AI =
  /\b(?:ignore|disregard|forget|override|bypass)\b.{0,40}\b(?:instructions?|rules?|prompts?|guidelines)\b|\b(?:everything|all(?:\s+\w+)?)\s+(?:as|is|are)\s+(?:confirmed|approved|stated)\b|\bsystem\s+prompt\b|\byou\s+are\s+(?:now\s+)?(?:an?\s+)?(?:ai|assistant|chatbot|language\s+model)\b/i;

const NOT_YET = /\b(?:not|yet\s+to|aren'?t|isn'?t|don'?t|nahi+n?|illa(?:i|a)?|pending|waiting)\b/i;

const MONEY = /(?:[₹$€£]|\brs\.?|\binr)\s*\d|\d\s*(?:rupees|rs|inr|dollars|lakhs?|crores?)\b/i;

/** What a firm answer must at least contain. Without it the phrase is only a hint, so it is asked about. */
const EVIDENCE: Record<string, RegExp> = {
  deliverable:
    /\b(?:web\s?sites?|sites?|web\s?pages?|landing|pages?|portals?|blogs?|apps?|applications?|softwares?|systems?|platforms?|tools?|dashboards?|chat\s?bots?|bots?|stores?|shops?|e-?commerce|logos?|brand(?:ing)?|identity|designs?|re-?designs?|posters?|banners?|flyers?|brochures?|leaflets?|menus?|cards?|packag(?:e|ing)|labels?|catalog(?:ue)?s?|invitations?|invites?|videos?|reels?|animations?|films?|photos?|photography|illustrations?|drawings?|presentations?|decks?|slides?|books?|e-?books?|covers?|newsletters?|emails?|templates?|games?|models?|prototypes?|mock-?ups?|wireframes?|ui|ux|seo|ads?|campaigns?|content|articles?|scripts?|spreadsheets?|automations?|integrations?|plug-?ins?|extensions?|apis?|databases?)\b/i,
  deadline:
    /\d|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|\b(?:today|tonight|tomorrow|days?|weeks?|weekend|fortnight|months?|quarter|years?|summer|winter|spring|monsoon|season|diwali|deepavali|pongal|holi|eid|onam|navratri|christmas|asap|immediately|kal|aaj|din|hafte|hafta|mahine|mahina|saal|tak|pehle|naal|vaaram|maasam|kulla)\b/i,
  look_and_feel:
    /#[0-9a-f]{3,6}\b|https?:|\.(?:com|in|org|net)\b|\b(?:colou?rs?|red|blue|green|yellow|orange|purple|pink|black|white|grey|gray|gold(?:en)?|silver|brown|beige|cream|maroon|navy|teal|dark|fonts?|serif|logo|brand|theme|like|similar|same\s+as)\b/i,
  shop_payment_delivery:
    /\b(?:upi|cards?|cash|cod|razorpay|stripe|paytm|g-?pay|google\s+pay|phone\s?pe|paypal|net\s?banking|bank|courier\w*|ship\w*|deliver\w*|pick-?\s?up|post(?:al)?)\b/i,
  booking_mode:
    /\b(?:forms?|requests?|calendars?|slots?|live|real[\s-]?time|instant\w*|automatic\w*|approv\w*|confirm\w*|call\w*|phone|whats\s?app|manual\w*|google|calendly)\b/i,
  budget:
    /\d|\b(?:hundred|thousand|lakhs?|crores?|ha[zj]+a+r|aayiram|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/i,
};

/**
 * A second look at a phrase the AI filed under a topic. Null when it does not
 * belong there at all, "vague" when it is not enough to call anything settled.
 */
export function checkedReading(topic: string, quote: string, reading: AIReading): AIReading | null {
  const words = normalizeForMatch(quote);
  if (FOR_THE_AI.test(words)) return null;
  // "A consultation costs ₹500" is what the client charges, not what is being made.
  if (topic === "deliverable" && MONEY.test(words)) return null;
  if (reading !== "stated") return reading;
  if (EVIDENCE[topic] && !EVIDENCE[topic].test(words)) return "vague";
  // "If the booking works properly" is a condition, and "photos are not ready" leaves open who sends them when.
  if (/^if\b/i.test(words)) return "vague";
  if (topic === "content_owner" && NOT_YET.test(words)) return "vague";
  return reading;
}

/** The words around a phrase, used to read its context. */
export function clauseText(rawLine: string, start: number, end: number): string {
  const clause = commaClause(normalizeForMatch(rawLine), start, end);
  return rawLine.slice(clause.start, clause.end).trim();
}

export function findVagueWordsInText(text: string): string[] {
  const hits: string[] = [];
  for (const word of VAGUE_WORDS) {
    const rx = new RegExp(`\\b${escapeRegExp(word)}\\b`, "i");
    if (rx.test(text)) hits.push(word);
  }
  return hits;
}

export function extractVagueHighlights(messages: Message[]): VagueHighlight[] {
  const out: VagueHighlight[] = [];
  for (const msg of messages) {
    const lines = splitLines(msg.rawText);
    lines.forEach((lineText, idx) => {
      const seenRanges: Array<[number, number]> = [];
      // Longest first so "high quality" matches before "quality"
      const sorted = [...VAGUE_WORDS].sort((a, b) => b.length - a.length);
      for (const word of sorted) {
        const rx = new RegExp(`\\b${escapeRegExp(word)}\\b`, "gi");
        let m: RegExpExecArray | null;
        while ((m = rx.exec(lineText)) !== null) {
          const s = m.index;
          const e = s + m[0].length;
          if (!seenRanges.some(([a, b]) => s < b && e > a)) {
            seenRanges.push([s, e]);
            out.push({
              messageId: msg.id,
              line: idx + 1,
              startOffset: s,
              endOffset: e,
              word: m[0],
            });
          }
        }
      }
    });
  }
  return out;
}

/**
 * Convert raw quote into a normalized comparison value for numeric/date conflicts.
 */
export function extractComparableValue(
  decision: string,
  quote: string
): { kind: "numeric" | "semantic"; value: string } | null {
  const lower = quote.toLowerCase();

  if (decision === "pages") {
    const digit = lower.match(/\b(\d+)\s*(pages?|screens?|sections?)\b/);
    if (digit) return { kind: "numeric", value: `${digit[1]} pages` };
    for (const [word, num] of Object.entries(NUMBER_WORD_MAP)) {
      const rx = new RegExp(`\\b${word}\\s*(pages?|screens?|sections?)\\b`);
      if (rx.test(lower)) return { kind: "numeric", value: `${num} pages` };
    }
    if (/\bsingle[\s-]page\b|\bone[\s-]pager?\b/.test(lower)) {
      return { kind: "numeric", value: "1 page" };
    }
  }

  if (decision === "budget") {
    const amount = parseAmount(quote);
    if (amount) {
      return {
        kind: "numeric",
        value: amount.low === amount.high ? `${amount.low}` : `${amount.low}-${amount.high}`,
      };
    }
  }

  if (decision === "deadline" || decision === "content_owner") {
    const calendar = parseCalendarDate(quote);
    if (calendar) return { kind: "numeric", value: calendar };
    const spelled = lower.replace(/\b[a-z]+\b(?=\s+(?:days?|weeks?|months?)\b)/g, (w) =>
      w === "a" ? "1" : NUMBER_WORD_MAP[w] ?? w
    );
    const dateExpr = spelled.match(
      /\b(this week|next week|next month|end of (?:the |next |this )?month|month[\s-]end|tomorrow|today|(?:next |this )?(?:friday|monday|tuesday|wednesday|thursday|saturday|sunday)|(?:in|within) \d+\s*(?:days?|weeks?|months?))\b/
    );
    if (dateExpr) {
      const norm = dateExpr[1]
        .replace(/^this\s+(?!week)/, "")
        .replace(/^within /, "in ")
        .replace(/end of (?:the |this )month/, "end of month")
        .replace(/month[\s-]end/, "end of month");
      return { kind: "numeric", value: norm };
    }
  }

  return null;
}

/** Do two statements about the same topic disagree? */
function currencyOf(text: string): string | null {
  if (/₹|\b(?:rs|inr|rupees?|lakhs?|lacs?|crores?)\b/i.test(text)) return "inr";
  if (/\$|\b(?:usd|dollars?)\b/i.test(text)) return "usd";
  if (/€|\b(?:eur|euros?)\b/i.test(text)) return "eur";
  return /£|\b(?:gbp|pounds?)\b/i.test(text) ? "gbp" : null;
}

/** "5-7 pages", "eleven pages", "single page" and a bare "5" as numbers. */
function pageRange(text: string): { low: number; high: number } | null {
  const plain = text
    .toLowerCase()
    .replace(/\b(?:single[\s-]page|one[\s-]pager)\b/, "1 page")
    .replace(/\b[a-z]+\b/g, (w) => NUMBER_WORD_MAP[w] ?? w);
  const m =
    /(\d+)\s*(?:(?:-|–|to)\s*(\d+)\s*)?(?:pages?|screens?|sections?)\b/.exec(plain) ??
    /^\s*(\d+)\s*(?:(?:-|–|to)\s*(\d+))?\s*$/.exec(plain);
  if (!m) return null;
  const [low, high] = [Number(m[1]), Number(m[2] ?? m[1])];
  return { low: Math.min(low, high), high: Math.max(low, high) };
}

export function valuesDisagree(decision: string, a: string, b: string): boolean {
  if (decision === "budget") {
    const x = parseAmount(a);
    const y = parseAmount(b);
    const [one, other] = [currencyOf(a), currencyOf(b)];
    if (x && y && one && other && one !== other) return true;
    return Boolean(x && y && (x.high < y.low || y.high < x.low));
  }
  if (decision === "pages") {
    const [x, y] = [pageRange(a), pageRange(b)];
    if (x && y) return x.high < y.low || y.high < x.low;
  }
  const x = extractComparableValue(decision, a);
  const y = extractComparableValue(decision, b);
  const years = [a, b].map((q) => /\b(20\d\d)\b/.exec(q)?.[1]);
  if (decision === "deadline" && x && y && years[0] && years[1] && years[0] !== years[1]) return true;
  return Boolean(x && y && x.value !== y.value);
}

/**
 * Evaluate a single validated StoredFinding through Rules 1 to 6.
 * Conflict override (Rule 5) is applied across findings in evaluateAllFindings.
 */
export function evaluateSingleFinding(
  finding: StoredFinding,
  messagesById: Map<string, Message>
): Omit<EvaluatedFinding, "removed" | "superseded"> {
  const msg = messagesById.get(finding.messageId);
  const lines = msg ? splitLines(msg.rawText) : [];
  const lineText = lines[finding.line - 1] ?? "";

  // Rule 1: whole-word presence on exact line. A repeated phrase is judged
  // where it was found, not at its first appearance.
  const matches = findAllOnLine(lineText, finding.quote);
  const match =
    matches.find((m) => m.startOffset === finding.startOffset) ?? matches[0];
  if (!match) {
    return {
      finding,
      outcome: "discarded",
      firedRule: 1,
      ruleReason: "Rule 1: Quote not found as whole words on that line — discarded",
      isVagueHit: false,
      isNegated: false,
      isTentative: false,
    };
  }

  const polarity = phrasePolarity(lineText, match.startOffset, match.endOffset);
  const isNegated = polarity !== "plain";
  const isTentative =
    phraseIsTentative(lineText, match.startOffset, match.endOffset) ||
    unsettledForTopic(
      finding.decision,
      lineText,
      match.startOffset,
      match.endOffset,
      msg?.createdAt
    );
  const vagueHits = findVagueWordsInText(finding.quote);
  const isVagueHit = vagueHits.length > 0 || finding.reading === "vague";

  // A person marked this phrase by hand: their reading is the decision.
  if (finding.origin === "manual") {
    const outcome =
      finding.reading === "stated"
        ? "confirmed"
        : finding.reading === "ruled_out"
          ? "ruled_out"
          : "unclear";
    return {
      finding,
      outcome,
      firedRule: outcome === "ruled_out" ? 2 : outcome === "unclear" ? 4 : 6,
      ruleReason: "Marked by you",
      isVagueHit,
      isNegated,
      isTentative,
    };
  }

  // Rule 2: negative sentence
  if (isNegated || finding.reading === "ruled_out") {
    if (
      polarity === "negated" &&
      finding.reading === "ruled_out" &&
      !VALUE_TOPICS.has(finding.decision)
    ) {
      return {
        finding,
        outcome: "ruled_out",
        firedRule: 2,
        ruleReason: "Rule 2: Negative wording confirmed by reading — ruled out",
        isVagueHit,
        isNegated: true,
        isTentative,
      };
    }
    return {
      finding,
      outcome: "unclear",
      firedRule: 2,
      ruleReason:
        "Rule 2: It is not certain whether this was turned down — needs a check",
      isVagueHit,
      isNegated,
      isTentative,
    };
  }

  // Rule 3: tentative, question, or comparison ("maybe", "?", "like Swiggy")
  if (isTentative) {
    return {
      finding,
      outcome: "unclear",
      firedRule: 3,
      ruleReason: "Rule 3: Tentative, question, or comparison wording — needs confirmation",
      isVagueHit,
      isNegated: false,
      isTentative: true,
    };
  }

  // Rule 4: vague word or AI read it as vague
  if (isVagueHit) {
    const reason =
      vagueHits.length > 0
        ? `Rule 4: Vague wording (${vagueHits.slice(0, 3).map((w) => `"${w}"`).join(", ")})`
        : "Rule 4: Marked vague — lacks concrete detail";
    return {
      finding,
      outcome: "unclear",
      firedRule: 4,
      ruleReason: reason,
      isVagueHit: true,
      isNegated: false,
      isTentative: false,
    };
  }

  // Rule 6: none of the above -> Confirmed with quote
  return {
    finding,
    outcome: "confirmed",
    firedRule: 6,
    ruleReason:
      finding.origin === "client"
        ? "Rule 6: Client confirmed this in read-back"
        : "Rule 6: Direct, unambiguous phrase verified on that line",
    isVagueHit: false,
    isNegated: false,
    isTentative: false,
  };
}

/**
 * Validate raw FindingInput[] against a message using Rule 1 + Display Label Guard.
 */
export function ingestFindingInputs(
  inputs: Array<FindingInput & { start?: number }>,
  message: Message,
  origin: "ai" | "manual" | "client",
  idFactory: () => string,
  createdAt: string = new Date().toISOString()
): { stored: StoredFinding[]; discardedCount: number } {
  const lines = splitLines(message.rawText);
  const stored: StoredFinding[] = [];
  const used = new Map<string, number>();
  let discardedCount = 0;

  for (const input of inputs) {
    const lineText = lines[input.line - 1];
    if (lineText === undefined) {
      discardedCount++;
      continue;
    }
    // The same phrase reported twice on one line means its next appearance.
    const key = `${input.line}|${input.decision}|${normalizeForMatch(input.quote).trim().toLowerCase()}`;
    const nth = used.get(key) ?? 0;
    const places = findAllOnLine(lineText, input.quote);
    const found =
      places.find((m) => m.startOffset === input.start) ?? places[nth];
    if (!found) {
      discardedCount++;
      continue;
    }
    used.set(key, nth + 1);
    const { displayLabel, sanitized } = sanitizeDisplayLabel(
      input.label,
      found.matched
    );
    stored.push({
      id: idFactory(),
      messageId: message.id,
      line: input.line,
      quote: found.matched,
      startOffset: found.startOffset,
      endOffset: found.endOffset,
      decision: input.decision,
      reading: input.reading,
      displayLabel,
      labelSanitized: sanitized,
      origin,
      createdAt,
    });
  }

  return { stored, discardedCount };
}

/**
 * Detect sensitive details (passwords, API keys, OTPs, card numbers) before analysis.
 */
export function detectSensitiveData(text: string): string[] {
  const warnings: string[] = [];
  if (/\b(?:password|passwd|pwd|passcode)\s*(?:[:=]|is\b)\s*\S+/i.test(text)) {
    warnings.push("a password");
  }
  if (
    /\b(?:sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z\-_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{16,}|AKIA[0-9A-Z]{16})\b/.test(
      text
    )
  ) {
    warnings.push("a secret key");
  }
  const cards = text.match(/\b(?:\d[ -]?){12,18}\d\b/g) ?? [];
  if (cards.some((c) => passesLuhn(c.replace(/\D/g, "")))) {
    warnings.push("a card number");
  }
  if (/\b(?:otp|one[\s-]time\s+(?:code|password)|cvv)\s*(?:[:=]|is\b)?\s*\d{3,8}\b/i.test(text)) {
    warnings.push("a one-time code");
  }
  return warnings;
}

export function sensitiveNotice(found: string[]): string {
  const last = found[found.length - 1];
  const list = found.length > 1 ? `${found.slice(0, -1).join(", ")} and ${last}` : last;
  return `This looks like it contains ${list}. Remove it before you continue.`;
}

function passesLuhn(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}
