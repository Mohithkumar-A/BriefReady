import "server-only";
import { take, visitor } from "./limits";

/** Longest wait for one try. Two tries and a pause fit in the route's 45 seconds. */
const TRY_MS = 20_000;
const PER_VISITOR = 100;

export class AiUnavailable extends Error {}

function settings() {
  const base = process.env.AI_BASE_URL || "https://api.z.ai/api/paas/v4";
  const url = new URL(`${base.replace(/\/+$/, "")}/chat/completions`);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !local) throw new AiUnavailable("insecure address");
  return {
    url,
    key: process.env.AI_API_KEY ?? "",
    model: process.env.AI_MODEL || "glm-4.5-flash",
    perDay: Number(process.env.AI_DAILY_CALLS) || 500,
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

async function once(system: string, user: string, maxTokens: number, plain: boolean): Promise<Try> {
  const { url, key, model } = settings();
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TRY_MS),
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
 * Asks the model and checks its reply. One more try after a passing fault or a
 * reply of the wrong shape, then it gives up and the caller uses plain rules.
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
  const { perDay } = settings();
  let plain = false;
  let why = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!(await take(`ai:${who}`, PER_VISITOR)) || !(await take("ai", perDay))) {
      throw new AiUnavailable("daily limit");
    }
    const result = await once(system, user, maxTokens, plain);
    if ("text" in result) {
      const checked = check(jsonIn(result.text));
      if (checked !== null) return checked;
      why = "wrong shape";
      continue;
    }
    why = result.why;
    if (!result.retry) break;
    plain ||= Boolean(result.plain);
    if (attempt === 0) await new Promise((done) => setTimeout(done, 500));
  }
  throw new AiUnavailable(why);
}
