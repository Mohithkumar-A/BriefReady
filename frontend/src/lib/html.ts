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
