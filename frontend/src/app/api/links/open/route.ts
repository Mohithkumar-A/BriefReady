import { OpenLinkRequest } from "@/lib/wire";
import { endpoint } from "@/server/http";
import { openLink } from "@/server/links";

export const POST = endpoint("links/open", OpenLinkRequest, 1_000, ({ token }) => openLink(token));
