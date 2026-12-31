import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  AnswerLinkReply,
  AnswerLinkRequest,
  ClientAnswerSchema,
  ClientQuestionSchema,
  CreateLinkRequest,
  OpenLinkReply,
  ResultsReply,
} from "@/lib/wire";
import { query } from "./db";
import { Refused } from "./http";
import { take, visitor } from "./limits";

const LINK_DAYS = 14;
const LINKS_PER_VISITOR = 50;

/** The database holds only fingerprints, so a copy of it opens no link. */
const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");
const iso = (value: unknown) => new Date(value as string).toISOString();

/** Expired links go for good, with their answers, and so do old counters. */
async function eraseExpired(): Promise<void> {
  await query(`delete from links where expires_at <= now()`);
  await query(`delete from usage where day < current_date - 2`);
}

export async function createLink(
  input: z.infer<typeof CreateLinkRequest>,
  request: Request
): Promise<{ expiresAt: string }> {
  if (!(await take(`link:${visitor(request)}`, LINKS_PER_VISITOR))) {
    throw new Refused(429, "daily link limit");
  }
  await eraseExpired();
  const hashes = [input.clientHash, input.ownerHash];
  const [made] = await query(
    `insert into links (client_hash, owner_hash, title, questions, sketch_ids, expires_at)
     values (decode($1, 'hex'), decode($2, 'hex'), $3, $4::jsonb,
             array(select jsonb_array_elements_text($5::jsonb)), now() + $6 * interval '1 day')
     on conflict do nothing
     returning expires_at`,
    [
      ...hashes,
      input.title,
      JSON.stringify(input.questions),
      JSON.stringify(input.sketchIds),
      LINK_DAYS,
    ]
  );
  if (made) return { expiresAt: iso(made.expires_at) };
  // The same request sent twice, for example after a lost reply, is not an error.
  const [same] = await query(
    `select expires_at from links
     where client_hash = decode($1, 'hex') and owner_hash = decode($2, 'hex')`,
    hashes
  );
  if (!same) throw new Refused(400, "fingerprint in use");
  return { expiresAt: iso(same.expires_at) };
}

async function find(token: string) {
  const [row] = await query(
    `select l.title, l.questions, l.sketch_ids, a.link_id is not null as answered
     from links l left join answers a on a.link_id = l.id
     where l.client_hash = decode($1, 'hex') and l.expires_at > now()`,
    [hash(token)]
  );
  return row;
}

export async function openLink(token: string): Promise<z.infer<typeof OpenLinkReply>> {
  const row = await find(token);
  if (!row) return { state: "closed" };
  if (row.answered) return { state: "answered" };
  return {
    state: "open",
    title: row.title as string,
    questions: z.array(ClientQuestionSchema).parse(row.questions),
    sketchIds: row.sketch_ids as string[],
  };
}

export async function answerLink(
  input: z.infer<typeof AnswerLinkRequest>
): Promise<z.infer<typeof AnswerLinkReply>> {
  const row = await find(input.token);
  if (!row) return { state: "closed" };
  if (row.answered) return { state: "answered" };
  const asked = new Set(
    z
      .array(ClientQuestionSchema)
      .parse(row.questions)
      .flatMap((q) => [q.decision, ...(q.also ? [q.also.id] : [])])
  );
  if ((row.sketch_ids as string[]).length > 0) asked.add("look_and_feel");
  if (input.answers.some((a) => !asked.has(a.decision))) throw new Refused(400, "not asked");
  // One statement, so two sendings at once or a deletion in between cannot slip through.
  const [saved] = await query(
    `insert into answers (link_id, answers, call_requested)
     select id, $2::jsonb, $3 from links
     where client_hash = decode($1, 'hex') and expires_at > now()
     on conflict (link_id) do nothing
     returning link_id`,
    [hash(input.token), JSON.stringify(input.answers), input.callRequested]
  );
  if (saved) {
    // An answer on the last day must still be there when the freelancer looks.
    await query(
      `update links set expires_at = greatest(expires_at, now() + $2 * interval '1 day')
       where client_hash = decode($1, 'hex')`,
      [hash(input.token), LINK_DAYS]
    );
    return { state: "saved" };
  }
  return { state: (await find(input.token)) ? "answered" : "closed" };
}

export async function linkResults(key: string): Promise<z.infer<typeof ResultsReply>> {
  const [row] = await query(
    `select a.answers, a.call_requested, a.created_at
     from links l left join answers a on a.link_id = l.id
     where l.owner_hash = decode($1, 'hex')`,
    [hash(key)]
  );
  if (!row) return { state: "gone" };
  if (!row.answers) return { state: "waiting" };
  return {
    state: "answered",
    answers: z.array(ClientAnswerSchema).parse(row.answers),
    callRequested: row.call_requested as boolean,
    submittedAt: iso(row.created_at),
  };
}

/** The reply is the same whether or not the link existed, so keys cannot be tried out. */
export async function deleteLink(key: string): Promise<{ deleted: true }> {
  await query(`delete from links where owner_hash = decode($1, 'hex')`, [hash(key)]);
  return { deleted: true };
}
