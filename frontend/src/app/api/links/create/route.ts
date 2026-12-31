import { CreateLinkRequest } from "@/lib/wire";
import { endpoint } from "@/server/http";
import { createLink } from "@/server/links";

export const POST = endpoint("links/create", CreateLinkRequest, 48_000, createLink);
