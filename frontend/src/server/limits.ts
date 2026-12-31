import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { hasDatabase, query } from "./db";

const fallbackSecret = randomBytes(32).toString("hex");
const memory = new Map<string, number>();
const today = () => new Date().toISOString().slice(0, 10);

/** The visitor's address as a scrambled code that changes every day. */
export function visitor(request: Request): string {
  const address =
    request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-real-ip") ?? "local";
  return createHmac("sha256", process.env.USAGE_SECRET || fallbackSecret)
    .update(`${today()}|${address.split(",")[0].trim()}`)
    .digest("hex")
    .slice(0, 24);
}

/** Counts one use. False once the day's limit is passed. */
export async function take(bucket: string, limit: number): Promise<boolean> {
  const day = today();
  if (hasDatabase()) {
    try {
      const [row] = await query(
        `insert into usage (day, bucket, count) values ($1::date, $2, 1)
         on conflict (day, bucket) do update set count = usage.count + 1
         returning count`,
        [day, bucket]
      );
      return Number(row.count) <= limit;
    } catch {
      // Counting in memory is weaker, but still a limit while the database is down.
    }
  }
  for (const key of memory.keys()) if (!key.startsWith(day)) memory.delete(key);
  const key = `${day}|${bucket}`;
  const count = (memory.get(key) ?? 0) + 1;
  memory.set(key, count);
  return count <= limit;
}
