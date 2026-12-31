/**
 * Decides whether a question reworded by AI may be shown to a client. It must
 * ask the same thing, so it may not bring in anything that was not there.
 */
const plain = (text: string) =>
  text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').toLowerCase();

export function acceptableWording(original: string, quotes: string[], next: string): boolean {
  const text = next.trim();
  if (text.length < 8 || text.length > 200 || !text.endsWith("?")) return false;
  if (/[\n<>{}]|https?:|www\.|recommend/i.test(text)) return false;
  const known = plain([original, ...quotes].join(" "));
  // A choice must stay a choice: "upkeep or training?" may not become "need help?".
  const choices = (t: string) => (t.match(/\bor\b/gi) ?? []).length + (t.match(/,/g) ?? []).length;
  if (/\bor\b/i.test(original) && !/\bor\b/i.test(text)) return false;
  if (choices(text) < choices(original) - 1 || text.length < original.length * 0.5) return false;
  // No new numbers, and no new names in the middle of a sentence.
  const numbers = text.match(/\d[\d,.]*/g) ?? [];
  if (numbers.some((n) => !known.includes(n.replace(/[.,]+$/, "")))) return false;
  const names = [...text.matchAll(/(?<![.!?:"\u201c]\s*|^)\b[A-Z][A-Za-z]+/g)].map((m) => m[0]);
  if (names.some((n) => !known.includes(n.toLowerCase()))) return false;
  // What the client said stays in the question, word for word.
  const said = [...plain(original).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  return said.every((s) => plain(text).includes(s));
}
