/**
 * Straightens curly quotes and odd spaces so that "don’t", typed on a phone,
 * reads the same as "don't". Every replacement is one character for one
 * character, so positions in the result still point at the original text.
 */
export function normalizeForMatch(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201B\u02BC\u00B4`]/g, "'")
    .replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/[\u00A0\u2007\u202F]/g, " ");
}

/** Every calendar month, spelled out so "3 marketing pages" is never a date. */
export const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const MONTH_INDEX: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export interface AmountRange {
  low: number;
  high: number;
}

const UNIT: Record<string, number> = {
  k: 1_000,
  thousand: 1_000,
  l: 100_000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  lacs: 100_000,
  cr: 10_000_000,
  crore: 10_000_000,
  crores: 10_000_000,
};

/** Reads "₹45,000", "45k", "1.5 lakh" and "40k to 50k" as numbers. */
export function parseAmount(quote: string): AmountRange | null {
  const rx =
    /(\d[\d,]*(?:\.\d+)?)\s*(thousand|lakhs?|lacs?|crores?|cr|k|l)?(?![a-z])/gi;
  const found: Array<{ n: number; unit?: string }> = [];
  for (const m of quote.matchAll(rx)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(n)) found.push({ n, unit: m[2]?.toLowerCase() });
  }
  if (found.length === 0) return null;
  // "40-50k" means 40k to 50k: the first number borrows the unit of the last.
  const lastUnit = found[found.length - 1].unit;
  const values = found
    .slice(0, 2)
    .map((f) => f.n * (UNIT[f.unit ?? (f.n < 1000 ? (lastUnit ?? "") : "")] ?? 1));
  return { low: Math.min(...values), high: Math.max(...values) };
}

/** Reads "20 Jan", "January 20th" and "20/01/2027" as the same day. */
export function parseCalendarDate(quote: string): string | null {
  const q = quote.toLowerCase();
  const dayFirst = q.match(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})\\b`)
  );
  const monthFirst = q.match(
    new RegExp(`\\b(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)
  );
  if (dayFirst) return `${MONTH_INDEX[dayFirst[2].slice(0, 3)]}-${Number(dayFirst[1])}`;
  if (monthFirst) return `${MONTH_INDEX[monthFirst[1].slice(0, 3)]}-${Number(monthFirst[2])}`;
  const numeric = q.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-]\d{2,4})?\b/);
  if (numeric) {
    // Day first, as written in India and most of the world.
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return `${month}-${day}`;
  }
  return null;
}

/**
 * The first and last day a phrase can mean, counted from the day it was
 * written: "next month" on 1 January is 1 to 28 February. Null when unknown.
 */
export function daySpan(quote: string, writtenAt: string): [Date, Date] | null {
  const q = normalizeForMatch(quote).toLowerCase();
  const said = new Date(writtenAt);
  if (Number.isNaN(said.getTime())) return null;
  const today = new Date(said.getFullYear(), said.getMonth(), said.getDate());
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const plus = (days: number) => new Date(y, m, d + days);
  const date = parseCalendarDate(q);
  if (date) {
    const [month, day] = date.split("-").map(Number);
    let on = new Date(y, month - 1, day);
    // "5 January" written in December is the coming one.
    if (on.getTime() < plus(-60).getTime()) on = new Date(y + 1, month - 1, day);
    return [on, on];
  }
  if (/\btoday\b/.test(q)) return [today, today];
  if (/\btomorrow\b/.test(q)) return [plus(1), plus(1)];
  if (/\bend of (?:the )?next month\b/.test(q)) return [new Date(y, m + 1, 24), new Date(y, m + 2, 0)];
  if (/\bnext month\b/.test(q)) return [new Date(y, m + 1, 1), new Date(y, m + 2, 0)];
  if (/\b(?:end of (?:the |this )?month|month[\s-]end)\b/.test(q)) return [today, new Date(y, m + 1, 0)];
  if (/\bnext week\b/.test(q)) return [plus(1), plus(13)];
  if (/\bthis week\b/.test(q)) return [today, plus(6)];
  return null;
}

/** Long text in parts that fit on a page, cut between sentences or words. */
export function chunks(text: string, most = 700): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > most) {
    const part = rest.slice(0, most);
    const at = Math.max(part.lastIndexOf(". "), part.lastIndexOf("? "), part.lastIndexOf("! "));
    const cut = at > most * 0.5 ? at + 1 : part.lastIndexOf(" ") > 0 ? part.lastIndexOf(" ") : most;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return rest ? [...out, rest] : out;
}

/** Joins ["a", "b", "c"] as "a, b and c" without repeating contained phrases. */
export function joinPhrases(items: string[]): string {
  const kept = distinctPhrases(items);
  if (kept.length <= 1) return kept[0] ?? "";
  // "UPI and cards, pan-India shipping" reads better than two "and"s.
  if (kept.some((k) => /\band\b|[,:]/.test(k))) return kept.join(", ");
  return `${kept.slice(0, -1).join(", ")} and ${kept[kept.length - 1]}`;
}

/** "booking" says nothing that "book an appointment" does not. */
const bookingKey = (t: string) => ` ${t.toLowerCase().replace(/\bbook(?:ings?)?\b/g, "book")} `;
const isBareBooking = (t: string) => bookingKey(t).trim() === "book";

export function distinctPhrases(items: string[]): string[] {
  const out: string[] = [];
  for (const raw of items) {
    const item = raw.trim();
    if (!item) continue;
    const low = item.toLowerCase();
    if (out.some((o) => o.toLowerCase().includes(low))) continue;
    if (isBareBooking(item) && out.some((o) => bookingKey(o).includes(" book "))) continue;
    for (let i = out.length - 1; i >= 0; i--) {
      const said = low.includes(out[i].toLowerCase());
      if (said || (isBareBooking(out[i]) && bookingKey(item).includes(" book "))) out.splice(i, 1);
    }
    out.push(item);
  }
  return out;
}
