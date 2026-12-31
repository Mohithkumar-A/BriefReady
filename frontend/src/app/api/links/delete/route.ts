import { OwnerRequest } from "@/lib/wire";
import { endpoint } from "@/server/http";
import { deleteLink } from "@/server/links";

export const POST = endpoint("links/delete", OwnerRequest, 1_000, ({ key }) => deleteLink(key));
