import { chunks } from "./text";

const ALLOWED_TAGS = new Set([
  "B", "STRONG", "I", "EM", "U", "UL", "OL", "LI", "P", "BR", "DIV",
]);
const DROPPED_TAGS = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "IFRAME", "OBJECT"]);

/** DOMParser documents are inert: nothing in them loads or runs. */
function parse(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, "text/html").body;
}

/** Keeps bold, italic and lists; removes every other tag and all attributes. */
export function sanitizeHtml(input: string): string {
  if (typeof DOMParser === "undefined") return escapeText(input.replace(/<[^>]*>/g, " "));
  const root = parse(input);
  clean(root);
  return root.innerHTML;
}

function escapeText(text: string): string {
  return text.replace(/&(?!\w+;|#)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function clean(node: Node): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) continue;
    if (child.nodeType !== 1 || DROPPED_TAGS.has((child as Element).tagName.toUpperCase())) {
      node.removeChild(child);
      continue;
    }
    const el = child as Element;
    if (!ALLOWED_TAGS.has(el.tagName)) {
      node.replaceChild(el.ownerDocument.createTextNode(el.textContent ?? ""), el);
      continue;
    }
    for (const name of el.getAttributeNames()) el.removeAttribute(name);
    clean(el);
  }
}

/** The words alone, on one line: bullets become "a, b". */
export function htmlToLine(html: string): string {
  if (typeof DOMParser === "undefined") return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const parts: string[] = [""];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) parts[parts.length - 1] += child.textContent ?? "";
      else {
        const block = /^(?:LI|UL|OL|P|DIV|BR)$/.test((child as Element).tagName);
        if (block) parts.push("");
        walk(child);
        if (block) parts.push("");
      }
    }
  };
  walk(parse(sanitizeHtml(html)));
  return parts
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .reduce((line, p) => (line === "" ? p : /[:,;.]$/.test(line) ? `${line} ${p}` : `${line}, ${p}`), "");
}

const LONG = 900;

/** A paragraph longer than a good part of a page, as several. Bold and italic go on in each. */
function shortened(el: Element): string[] {
  if ((el.textContent ?? "").length <= LONG) return [el.outerHTML];
  const tag = el.tagName.toLowerCase();
  const parts: string[] = [];
  let now = "";
  let size = 0;
  const add = (html: string, length: number) => {
    if (size > 0 && size + length > LONG) {
      parts.push(now);
      now = "";
      size = 0;
    }
    now += (now ? " " : "") + html;
    size += length;
  };
  for (const child of Array.from(el.childNodes)) {
    const inline = child.nodeType === 1 && /^(?:B|STRONG|I|EM|U)$/.test((child as Element).tagName) ? (child as Element).tagName.toLowerCase() : null;
    if (child.nodeType === 1 && !inline) add((child as Element).outerHTML, child.textContent?.length ?? 0);
    else for (const piece of chunks(child.textContent ?? "")) add(inline ? `<${inline}>${escapeText(piece)}</${inline}>` : escapeText(piece), piece.length);
  }
  if (now) parts.push(now);
  return parts.map((html) => `<${tag}>${html}</${tag}>`);
}

/** Formatted text in pieces that can go on separate pages: its paragraphs, lists and loose lines. */
export function richParts(html: string): string[] {
  const root = parse(sanitizeHtml(html));
  const parts: string[] = [];
  let loose = "";
  const close = () => {
    if (loose.length > LONG) parts.push(...shortened(parse(`<p>${loose}</p>`).firstElementChild!));
    else if (loose.replace(/<br>/g, "").trim()) parts.push(loose);
    loose = "";
  };
  for (const child of Array.from(root.childNodes)) {
    const el = child as Element;
    if (child.nodeType === 1 && /^(?:P|DIV)$/.test(el.tagName)) {
      close();
      if (el.textContent?.trim()) parts.push(...shortened(el));
    } else if (child.nodeType === 1 && /^(?:UL|OL)$/.test(el.tagName)) {
      close();
      const tag = el.tagName.toLowerCase();
      Array.from(el.children).forEach((li, i) =>
        parts.push(tag === "ol" ? `<ol start="${i + 1}">${li.outerHTML}</ol>` : `<ul>${li.outerHTML}</ul>`)
      );
    } else if (child.nodeType === 1 && el.tagName === "BR") close();
    else loose += child.nodeType === 1 ? el.outerHTML : escapeText(child.textContent ?? "");
  }
  close();
  return parts;
}

/** The saved formatting of a line, as long as it still says the same as the line. */
export function formatFor(line: string, html: string | undefined): string | null {
  return html && htmlToLine(html) === line.replace(/\s+/g, " ").trim() ? sanitizeHtml(html) : null;
}

/** Turns the small set of allowed formatting into tidy Markdown text. */
export function htmlToMarkdown(html: string): string {
  if (typeof DOMParser === "undefined") return html.replace(/<[^>]*>/g, " ").trim();
  return render(parse(sanitizeHtml(html)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function render(node: Node): string {
  let out = "";
  let item = 0;
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) {
      out += (child.textContent ?? "").replace(/\s+/g, " ");
      continue;
    }
    const tag = (child as Element).tagName;
    const inner = render(child);
    switch (tag) {
      case "BR":
        out += "\n";
        break;
      case "B":
      case "STRONG":
        out += wrap(inner, "**");
        break;
      case "I":
      case "EM":
        out += wrap(inner, "*");
        break;
      case "LI":
        item++;
        out += `${(node as Element).tagName === "OL" ? `${item}.` : "-"} ${inner.trim()}\n`;
        break;
      case "UL":
      case "OL":
        out = `${out.trimEnd()}${out.trim() ? "\n" : ""}${inner}`;
        break;
      case "P":
      case "DIV":
        out = `${out}${out && !out.endsWith("\n") ? "\n" : ""}${inner}\n`;
        break;
      default:
        out += inner;
    }
  }
  return out;
}

function wrap(text: string, mark: string): string {
  const body = text.trim();
  if (!body) return text;
  const lead = text.slice(0, text.indexOf(body));
  const tail = text.slice(text.indexOf(body) + body.length);
  return `${lead}${mark}${body}${mark}${tail}`;
}
