import { NEGATIVE_PATTERNS, TENTATIVE_PATTERNS, VAGUE_WORDS } from "./decisions";
import {
  EvaluatedFinding,
  FindingInput,
  Message,
  StoredFinding,
  VagueHighlight,
} from "./schema";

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

/**
 * Rule 1: Is the quote on that exact line as whole words?
 * Returns exact character offsets within that line, or null if invalid.
 */
export function findWholeWordOnLine(
  lineText: string,
  quote: string
): { startOffset: number; endOffset: number; matched: string } | null {
  const cleaned = quote.trim();
  if (!cleaned) return null;

  const startsWord = /[A-Za-z0-9]/.test(cleaned[0]);
  const endsWord = /[A-Za-z0-9]/.test(cleaned[cleaned.length - 1]);
  const pattern =
    (startsWord ? "\\b" : "") +
    escapeRegExp(cleaned) +
    (endsWord ? "\\b" : "");
  const rx = new RegExp(pattern, "i");
  const match = rx.exec(lineText);
  if (!match || match.index === undefined) return null;

  return {
    startOffset: match.index,
    endOffset: match.index + match[0].length,
    matched: match[0],
  };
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

export function sentenceIsNegative(sentence: string): boolean {
  return NEGATIVE_PATTERNS.some((rx) => rx.test(sentence));
}

export function sentenceIsTentative(sentence: string): boolean {
  return TENTATIVE_PATTERNS.some((rx) => rx.test(sentence));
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
 * Extract the surrounding clause/sentence containing a quote so negation
 * ("We don't need online booking") is detected accurately.
 */
export function getSurroundingClause(
  lineText: string,
  startOffset: number,
  endOffset: number
): string {
  const before = lineText.slice(0, startOffset);
  const after = lineText.slice(endOffset);

  const leftBreak = Math.max(
    before.lastIndexOf("."),
    before.lastIndexOf(";"),
    before.lastIndexOf("!"),
    before.lastIndexOf("?"),
    before.lastIndexOf("—"),
    before.lastIndexOf(",")
  );
  const left = leftBreak >= 0 ? leftBreak + 1 : 0;

  const rightCandidates = [
    after.indexOf("."),
    after.indexOf(";"),
    after.indexOf("!"),
    after.indexOf("?"),
    after.indexOf(","),
  ].filter((x) => x >= 0);
  const right =
    rightCandidates.length > 0
      ? endOffset + Math.min(...rightCandidates)
      : lineText.length;

  return lineText.slice(left, right).trim();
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
    const money = lower.match(
      /(?:rs\.?|inr|₹|\$|usd|eur|€|£)\s*[\d,]+(?:\.\d+)?\s*(?:k|l|lakh|lakhs|cr)?|\b[\d,]+\s*(?:k|lakh|lakhs)\b/
    );
    if (money) {
      return { kind: "numeric", value: money[0].replace(/\s+/g, " ").trim() };
    }
  }

  if (decision === "deadline" || decision === "content_owner") {
    const dateExpr = lower.match(
      /\b(this week|next week|next month|end of (?:the )?(?:next )?month|month[\s-]end|tomorrow|today|next friday|this friday|friday|monday|tuesday|wednesday|thursday|saturday|sunday|in \d+\s*(?:days?|weeks?|months?)|\d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*\d{1,2})\b/
    );
    if (dateExpr) {
      const norm = dateExpr[1]
        .replace(/^this\s+/, "")
        .replace("end of the month", "end of month")
        .replace("month-end", "end of month");
      return { kind: "numeric", value: norm };
    }
  }

  return null;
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

  // Rule 1: whole-word presence on exact line
  const match = findWholeWordOnLine(lineText, finding.quote);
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

  const clause = getSurroundingClause(
    lineText,
    match.startOffset,
    match.endOffset
  );
  const isNegated = sentenceIsNegative(clause);
  const isTentative = sentenceIsTentative(clause);
  const vagueHits = findVagueWordsInText(finding.quote);
  const isVagueHit = vagueHits.length > 0 || finding.reading === "vague";

  // Rule 2: negative sentence
  if (isNegated) {
    if (finding.reading === "ruled_out") {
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
        "Rule 2: Negative wording in sentence, but reading did not confirm exclusion — needs check",
      isVagueHit,
      isNegated: true,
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
      finding.origin === "manual"
        ? "Rule 6: Verified exact quote added by you"
        : finding.origin === "client"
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
  inputs: FindingInput[],
  message: Message,
  origin: "ai" | "manual" | "client",
  idFactory: () => string
): { stored: StoredFinding[]; discardedCount: number } {
  const lines = splitLines(message.rawText);
  const stored: StoredFinding[] = [];
  let discardedCount = 0;

  for (const input of inputs) {
    const lineText = lines[input.line - 1];
    if (lineText === undefined) {
      discardedCount++;
      continue;
    }
    const found = findWholeWordOnLine(lineText, input.quote);
    if (!found) {
      discardedCount++;
      continue;
    }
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
      createdAt: new Date().toISOString(),
    });
  }

  return { stored, discardedCount };
}

/**
 * Detect sensitive details (passwords, API keys, OTPs, card numbers) before analysis.
 */
export function detectSensitiveData(text: string): string[] {
  const warnings: string[] = [];
  if (/\b(password|passwd|pwd)\s*[:=]\s*\S+/i.test(text)) {
    warnings.push("Possible password detected");
  }
  if (/\b(sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/.test(text)) {
    warnings.push("Possible API key or access token detected");
  }
  if (/\b(?:\d[ -]?){13,16}\b/.test(text)) {
    warnings.push("Possible card or account number detected");
  }
  if (/\botp\s*[:=]?\s*\d{4,6}\b/i.test(text)) {
    warnings.push("Possible OTP code detected");
  }
  return warnings;
}
