import { ReadRequest } from "@/lib/wire";
import { endpoint } from "@/server/http";
import { readWithAi } from "@/server/reading";

export const maxDuration = 45;

export const POST = endpoint("read", ReadRequest, 48_000, ({ text, topics }, request) =>
  readWithAi(request, text, topics)
);
