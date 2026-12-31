/** Checks for typed amounts and dates, shared by the client's page and the call sheet. */

const UNITS: Array<[RegExp, number]> = [
  [/^(?:k|thousand)$/i, 1_000],
  [/^(?:l|lacs?|lakhs?)$/i, 100_000],
  [/^(?:cr|crores?)$/i, 10_000_000],
];
const AMOUNT =
  /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|l|lacs?|lakhs?|cr|crores?)?$/i;

/** "30,000", "30k" and "1.5 lakh" are amounts; "abc" is not. */
export function amountOf(text: string): number | null {
  const m = AMOUNT.exec(text.trim());
  if (!m) return null;
  const unit = m[2] ? UNITS.find(([rx]) => rx.test(m[2]))?.[1] ?? 1 : 1;
  return Number(m[1].replace(/,/g, "")) * unit;
}

/** True only when both ends can be read and the first is the higher one. */
export function isReversedRange(from: string, to: string): boolean {
  const plain = (text: string) =>
    text.replace(/[$€£¥]|\b(?:rupees?|dollars?|usd|euros?|eur|pounds?|gbp|aud|cad|sgd|aed)\b/gi, "");
  const a = amountOf(plain(from));
  const b = amountOf(plain(to));
  return a !== null && b !== null && a > b;
}

const NAMES_A_CURRENCY =
  /[₹$€£¥]|\b(?:rs\.?|rupees?|inr|usd|us\s?dollars?|dollars?|eur|euros?|gbp|pounds?|aud|cad|sgd|aed|dirhams?|nzd|jpy|yen|chf)\b/i;

/** Adds ₹ only when no currency was named. */
export function withCurrency(text: string): string {
  return NAMES_A_CURRENCY.test(text) ? text : `₹${text}`;
}

/** Today where the person is, not in UTC: at 1 a.m. in India it is already the new day. */
export function todayIso(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
