import { RewordRequest } from "@/lib/wire";
import { endpoint } from "@/server/http";
import { rewordQuestions } from "@/server/rewording";

export const maxDuration = 45;

export const POST = endpoint("questions", RewordRequest, 32_000, ({ questions }, request) =>
  rewordQuestions(request, questions)
);
