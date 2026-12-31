import { AnswerLinkRequest } from "@/lib/wire";
import { endpoint } from "@/server/http";
import { answerLink } from "@/server/links";

export const POST = endpoint("links/answer", AnswerLinkRequest, 64_000, answerLink);
