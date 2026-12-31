import "server-only";
import { take, visitor } from "./limits";

/** Longest wait for one try, and for all tries together. The route allows 45 seconds. */
const TRY_MS = 25_000;
const TOTAL_MS = 38_000;
/** Pauses between tries. Free models are often busy for a moment only. */
const PAUSES = [600, 1_500, 3_000];
const PER_VISITOR = 200;

export class AiUnavailable extends Error {}

function settings() {
  const base = process.env.AI_BASE_URL || "https://api.z.ai/api/paas/v4";
  const url = new URL(`${base.replace(/\/+$/, "")}/chat/completions`);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !local) throw new AiUnavailable("insecure address");
  return {
    url,
    key: process.env.AI_API_KEY ?? "",
    // A busy model is followed by the other one, then by the first again.
    models: [process.env.AI_MODEL || "glm-4.5-flash", process.env.AI_BACKUP_MODEL].filter(
      (m): m is string => Boolean(m)
    ),
    perDay: Number(process.env.AI_DAILY_CALLS) || 900,
  };
}

export const aiEnabled = () =>
  Boolean(process.env.AI_API_KEY) && process.env.AI_ENABLED !== "false";

/** Extras differ between model families. One that is refused is left out on the next try. */
function extras(model: string): object {
  if (/^glm-4/.test(model)) return { thinking: { type: "disabled" } };
  return { response_format: { type: "json_object" } };
}

type Try = { text: string } | { retry: boolean; plain?: boolean; why: string };

async function once(
  model: string,
  system: string,
  user: string,
  maxTokens: number,
  plain: boolean,
  wait: number
): Promise<Try> {
  const { url, key } = settings();
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(wait),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.1,
        max_tokens: maxTokens,
        stream: false,
        ...(plain ? {} : extras(model)),
      }),
    });
    if (!response.ok) {
      const code = await response
        .json()
        .then((b: { error?: { code?: unknown } }) => String(b?.error?.code ?? ""))
        .catch(() => "");
      // A wrong key or an empty account does not get better by asking again.
      const hopeless = [401, 402, 403].includes(response.status) || code === "1113";
      return { retry: !hopeless, plain: response.status === 400, why: `status ${response.status}` };
    }
    const body = (await response.json()) as {
      choices?: Array<{ finish_reason?: string; message?: { content?: unknown } }>;
    };
    const choice = body.choices?.[0];
    if (choice?.finish_reason === "length") return { retry: false, why: "cut off" };
    const text = choice?.message?.content;
    return typeof text === "string" && text.trim() ? { text } : { retry: true, why: "empty" };
  } catch (error) {
    return { retry: true, why: (error as Error).name };
  }
}

/** The JSON object in a reply, with or without a code fence around it. */
export function jsonIn(text: string): unknown {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to < from) return null;
  try {
    return JSON.parse(text.slice(from, to + 1));
  } catch {
    return null;
  }
}

/**
 * Asks the model and checks its reply. It tries again after a passing fault or
 * a reply of the wrong shape, and gives up when the time is used.
 */
export async function askModel<T>(
  request: Request,
  system: string,
  user: string,
  maxTokens: number,
  check: (reply: unknown) => T | null
): Promise<T> {
  if (!aiEnabled()) throw new AiUnavailable("off");
  const who = visitor(request);
  const { perDay, models } = settings();
  const started = Date.now();
  const refusesExtras = new Set<string>();
  let why = "";
  for (let attempt = 0; attempt <= PAUSES.length; attempt++) {
    const left = TOTAL_MS - (Date.now() - started);
    if (left < 4_000) break;
    if (!(await take(`ai:${who}`, PER_VISITOR)) || !(await take("ai", perDay))) {
      throw new AiUnavailable("daily limit");
    }
    const model = models[attempt % models.length];
    const result = await once(
      model, system, user, maxTokens, refusesExtras.has(model), Math.min(TRY_MS, left)
    );
    if ("text" in result) {
      const checked = check(jsonIn(result.text));
      if (checked !== null) return checked;
      why = "wrong shape";
    } else {
      why = result.why;
      if (!result.retry) break;
      if (result.plain) refusesExtras.add(model);
    }
    if (attempt < PAUSES.length) {
      await new Promise((done) => setTimeout(done, PAUSES[attempt]));
    }
  }
  throw new AiUnavailable(why);
}
