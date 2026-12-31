import { OwnerRequest } from "@/lib/wire";
import { endpoint } from "@/server/http";
import { linkResults } from "@/server/links";

export const POST = endpoint("links/results", OwnerRequest, 1_000, ({ key }) => linkResults(key));
