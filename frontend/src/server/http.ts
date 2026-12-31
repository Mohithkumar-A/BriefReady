import "server-only";
import { z } from "zod";

/** A request the server turns down. The reason goes to the log, never to people. */
export class Refused extends Error {
  constructor(
    readonly status: 400 | 403 | 413 | 415 | 429,
    readonly reason: string
  ) {
    super(reason);
  }
}

const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/** Another website must not be able to use our AI or our links through a visitor. */
function checkSameSite(request: Request): void {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") throw new Refused(403, "other site");
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!URL.canParse(origin) || new URL(origin).host !== host) throw new Refused(403, "other origin");
}

async function readBody(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new Refused(415, "not json");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new Refused(400, "empty");
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    // The length a caller states cannot be trusted, so what arrives is counted.
    if (size > maxBytes) {
      await reader.cancel();
      throw new Refused(413, "too large");
    }
    parts.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new Refused(400, "bad json");
  }
}

/**
 * One endpoint: only POST, only from this site, only the expected shape.
 * The log line holds the endpoint, result and time, and never any content.
 */
export function endpoint<S extends z.ZodType>(
  name: string,
  schema: S,
  maxBytes: number,
  handle: (input: z.infer<S>, request: Request) => Promise<object>
) {
  return async function POST(request: Request): Promise<Response> {
    const started = Date.now();
    let status = 200;
    let reason: string | undefined;
    try {
      checkSameSite(request);
      const parsed = schema.safeParse(await readBody(request, maxBytes));
      if (!parsed.success) throw new Refused(400, "wrong shape");
      return Response.json(await handle(parsed.data, request), { headers: HEADERS });
    } catch (error) {
      const refused = error instanceof Refused;
      status = refused ? error.status : 503;
      reason = refused ? error.reason : `failed: ${(error as Error)?.name ?? "unknown"}`;
      return Response.json({ ok: false }, { status, headers: HEADERS });
    } finally {
      console.info(JSON.stringify({ at: name, status, reason, ms: Date.now() - started }));
    }
  };
}
