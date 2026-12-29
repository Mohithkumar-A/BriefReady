import { FindingInput } from "./schema";
import {
  findVagueWordsInText,
  getSurroundingClause,
  sentenceIsNegative,
  sentenceIsTentative,
  splitLines,
} from "./rules";

interface PatternSpec {
  decision: string;
  regex: RegExp;
  label?: (match: string) => string;
  forceVague?: boolean;
}

const EXTRACTION_PATTERNS: PatternSpec[] = [
  // Deliverable
  {
    decision: "deliverable",
    regex:
      /\b(e-?commerce\s+(?:store|site|website)|online\s+(?:store|shop)|web\s+app(?:lication)?|landing\s+page|portfolio\s+site|clinic\s+website|restaurant\s+website|website\s+redesign|website|mobile\s+app|dashboard|brand\s+refresh|redesign|store|shop)\b/gi,
  },
  // Pages or parts
  {
    decision: "pages",
    regex:
      /\b(\d+\s*(?:pages?|screens?|sections?)|(?:one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:pages?|screens?|sections?)|single[\s-]page|one[\s-]pager|home,\s*services(?:,\s*\w+)*|about\s+and\s+contact|contact\s+page|pricing\s+page|gallery\s+page|booking\s+page)\b/gi,
  },
  // Features (kept careful so negations still get extracted as reading: "ruled_out"!)
  {
    decision: "features",
    regex:
      /\b(online\s+booking|appointment\s+booking|booking\s+system|online\s+payments?|payment\s+gateway|payments?|whatsapp\s+button|whatsapp\s+chat|contact\s+form|inquiry\s+form|lead\s+form|blog(?:\s*\/\s*cms)?|cms|user\s+login|patient\s+portal|live\s+calendar|product\s+catalog(?:ue)?|shopping\s+cart|checkout|reviews?\s+section|multi-language|search|map|booking)\b/gi,
  },
  // Booking follow-up detail
  {
    decision: "booking_mode",
    regex:
      /\b(simple\s+(?:request|inquiry)\s+form|live\s+calendar(?:\s+with\s+time\s+slots)?|time[\s-]slot\s+picker|calendar\s+sync)\b/gi,
  },
  // Shop payment/delivery detail
  {
    decision: "shop_payment_delivery",
    regex:
      /\b(upi\s+and\s+cards?|razorpay|stripe|cash\s+on\s+delivery|pan[\s-]india\s+shipping|local\s+delivery|same[\s-]day\s+delivery|shipping\s+rates?|cod)\b/gi,
  },
  // Deadline
  {
    decision: "deadline",
    regex:
      /\b(before\s+(?:the\s+)?end\s+of\s+(?:next\s+|this\s+)?month|end\s+of\s+(?:the\s+)?(?:next\s+|this\s+)?month|month[\s-]end|launch(?:ing)?\s+(?:by\s+|on\s+|before\s+)?(?:next\s+week|next\s+friday|this\s+friday|friday|tomorrow|end\s+of\s+month|\d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)|next\s+week|next\s+month|next\s+friday|this\s+friday|in\s+\d+\s*(?:days?|weeks?|months?)|quickly|asap|soon|urgently|urgent|jaldi|\d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2})\b/gi,
  },
  // Content owner
  {
    decision: "content_owner",
    regex:
      /\b((?:we|client|i|dr\.?\s*\w+|marketing\s+team)\s+will\s+(?:send|share|provide|supply)\s+(?:all\s+|the\s+)?(?:final\s+)?(?:text|copy|photos?|images?|content|prices?|logos?)(?:\s+(?:and|&)\s+(?:text|copy|photos?|images?|content|prices?|logos?))*(?:\s+by\s+[a-z0-9\s]+)?|waiting\s+on\s+(?:photos?|images?|copy|content)\s+(?:next\s+month|next\s+week|till\s+[a-z0-9\s]+)|we\s+will\s+supply\s+all\s+product\s+photos[^.,;]*|you\s+write\s+the\s+copy|copywriting\s+included)\b/gi,
  },
  // Definition of done
  {
    decision: "definition_of_done",
    regex:
      /\b((?:done|finished|complete)\s+when\s+[^.,;]+|live\s+on\s+our\s+domain\s+and\s+tested\s+on\s+mobile|passes\s+mobile\s+speed\s+check|test\s+booking\s+works)\b/gi,
  },
  // Goal & audience
  {
    decision: "goal_audience",
    regex:
      /\b(for\s+(?:local\s+)?(?:families|patients|customers|founders|businesses|students|b2b\s+buyers|shoppers|clinics)[^.,;]*|goal\s+is\s+[^.,;]+|so\s+(?:people|visitors|patients)\s+can\s+[^.,;]+|lead\s+generation|more\s+bookings|direct\s+orders)\b/gi,
  },
  // Look & feel
  {
    decision: "look_and_feel",
    regex:
      /\b(like\s+[A-Z][A-Za-z0-9.]+|similar\s+to\s+[A-Z][A-Za-z0-9.]+|calm\s+and\s+trustworthy|warm\s+editorial|bold\s+dark|modern|simple|clean|professional|minimal(?:ist)?|sleek|premium|fresh|cool|attractive|user-friendly|intuitive|polished|stunning)\b/gi,
  },
  // Budget (leading \b breaks before ₹/$/€/£ non-word symbols)
  {
    decision: "budget",
    regex:
      /((?:(?:around|roughly|approx\.?|approximately)\s+)?(?:\b(?:rs\.?|inr|usd|eur)\s*|[₹$€£]\s*)[\d,]+(?:\.\d+)?(?:\s*(?:k|l|lakh|lakhs|cr))?(?:\s*(?:to|–|-)\s*(?:\b(?:rs\.?|inr|usd|eur)\s*|[₹$€£]\s*)?[\d,]+(?:\s*(?:k|l|lakh|lakhs))?)?|\baround\s+[\d,]+\s*(?:k|lakh|lakhs)\b|\b\d+k\b)/gi,
  },
  // Hosting & accounts
  {
    decision: "hosting_accounts",
    regex:
      /\b(already\s+have\s+(?:a\s+)?domain(?:\s+and\s+hosting)?|domain\s+on\s+(?:godaddy|namecheap|cloudflare)|hosting\s+on\s+(?:vercel|netlify|hostinger|aws)|need\s+hosting\s+setup|no\s+domain\s+yet)\b/gi,
  },
  // Approver
  {
    decision: "approver",
    regex:
      /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:will|handles|does)\s+(?:the\s+)?(?:final\s+)?approv(?:e|al|als)|i\s+(?:will\s+)?approve\s+everything|my\s+(?:co-?founder|partner|director|boss)\s+(?:will\s+)?approves?)\b/gi,
  },
  // Post-launch support
  {
    decision: "post_launch_support",
    regex:
      /\b(\d+\s*(?:days?|months?)\s+(?:of\s+)?(?:free\s+)?(?:support|maintenance)|monthly\s+maintenance|no\s+ongoing\s+support|handover\s+training|self-edit\s+training)\b/gi,
  },
];

/**
 * Local deterministic extractor used so the UI works end-to-end with zero API key.
 * Its output STILL passes through the exact same FindingInputSchema and 6-rule
 * engine that Nithees's paid-tier Gemini API route will feed.
 */
export function extractFindingsLocally(rawText: string): FindingInput[] {
  const lines = splitLines(rawText);
  const results: FindingInput[] = [];
  const seen = new Set<string>();

  lines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    if (!lineText.trim()) return;

    for (const spec of EXTRACTION_PATTERNS) {
      const rx = new RegExp(spec.regex.source, spec.regex.flags);
      let m: RegExpExecArray | null;
      while ((m = rx.exec(lineText)) !== null) {
        const quote = m[0].trim();
        if (!quote) continue;
        const start = m.index;
        const end = start + m[0].length;
        const dedupeKey = `${lineNum}:${spec.decision}:${quote.toLowerCase()}`;
        if (seen.has(dedupeKey)) continue;

        // Avoid redundant shorter substring inside same decision on same line
        const alreadyCovered = results.some(
          (r) =>
            r.line === lineNum &&
            r.decision === spec.decision &&
            r.quote.toLowerCase().includes(quote.toLowerCase())
        );
        if (alreadyCovered) continue;

        seen.add(dedupeKey);
        const clause = getSurroundingClause(lineText, start, end);
        const neg = sentenceIsNegative(clause);
        const tent = sentenceIsTentative(clause);
        const vague = findVagueWordsInText(quote).length > 0 || !!spec.forceVague;

        let reading: FindingInput["reading"] = "stated";
        if (neg) reading = "ruled_out";
        else if (vague || tent) reading = "vague";

        results.push({
          line: lineNum,
          quote,
          decision: spec.decision,
          reading,
          label: spec.label ? spec.label(quote) : quote,
        });
      }
    }
  });

  return results;
}
