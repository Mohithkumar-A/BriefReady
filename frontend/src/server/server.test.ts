import { createHash, randomBytes } from "node:crypto";
import { createServer, Server } from "node:http";
import { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as answer } from "@/app/api/links/answer/route";
import { POST as create } from "@/app/api/links/create/route";
import { POST as remove } from "@/app/api/links/delete/route";
import { POST as open } from "@/app/api/links/open/route";
import { POST as results } from "@/app/api/links/results/route";
import { POST as reword } from "@/app/api/questions/route";
import { POST as read } from "@/app/api/read/route";
import { query } from "./db";
import { checkFindings } from "./reading";

type Handler = (r: Request) => Promise<Response>;
const log = vi.spyOn(console, "info").mockImplementation(() => {});

async function call(handler: Handler, body: unknown, headers: Record<string, string> = {}) {
  const response = await handler(
    new Request("http://app.test/api/x", {
      method: "POST",
      headers: { "content-type": "application/json", host: "app.test", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
  return { status: response.status, body: await response.json(), headers: response.headers };
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function newLink(extra: object = {}) {
  const token = randomBytes(24).toString("hex");
  const key = randomBytes(24).toString("hex");
  return {
    token,
    key,
    body: {
      clientHash: sha(token),
      ownerHash: sha(key),
      title: "Clinic website",
      questions: [
        { decision: "budget", title: "Budget", question: "What is the budget?", quickAnswers: [] },
      ],
      sketchIds: ["editorial"],
      ...extra,
    },
  };
}
const answers = [{ decision: "budget", text: "₹50,000" }];

/** A pretend AI provider: each test says what it replies, in order. */
let ai: Server;
let replies: Array<{ status?: number; content?: string; body?: object }> = [];
let asked: Array<Record<string, unknown>> = [];
const MARK: Record<string, string> = { stated: "s", vague: "v", ruled_out: "n" };
type F = { line: number; quote: string; decision: string; reading: string };
const short = (list: F[]) => ({ f: list.map((x) => [x.line, x.quote, x.decision, MARK[x.reading]]) });
const findings = (list: F[]) => ({ content: JSON.stringify(short(list)) });

beforeAll(async () => {
  process.env.LOCAL_DATABASE = "memory://";
  delete process.env.DATABASE_URL;
  ai = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      asked.push({ ...JSON.parse(raw), auth: req.headers.authorization });
      const r = replies.shift() ?? { status: 500 };
      res.writeHead(r.status ?? 200, { "content-type": "application/json" });
      res.end(
        JSON.stringify(
          r.body ?? { choices: [{ finish_reason: "stop", message: { content: r.content ?? "" } }] }
        )
      );
    });
  });
  await new Promise<void>((done) => ai.listen(0, "127.0.0.1", done));
  process.env.AI_BASE_URL = `http://127.0.0.1:${(ai.address() as AddressInfo).port}/v4`;
  await query("select 1");
}, 30_000);
afterAll(() => ai.close());
beforeEach(async () => {
  replies = [];
  asked = [];
  log.mockClear();
  process.env.AI_API_KEY = "test-key";
  delete process.env.AI_ENABLED;
  delete process.env.AI_DAILY_CALLS;
  delete process.env.AI_MODEL;
  await query("delete from usage");
});

describe("client links on the server", () => {
  it("go from made, to answered, to collected, to deleted", async () => {
    const l = newLink();
    expect((await call(results, { key: l.key })).body).toEqual({ state: "gone" });
    const made = await call(create, l.body);
    expect(made.status).toBe(200);
    const days = (Date.parse(made.body.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThan(14.1);
    expect((await call(open, { token: l.token })).body).toMatchObject({
      state: "open", title: "Clinic website", sketchIds: ["editorial"],
    });
    expect((await call(results, { key: l.key })).body).toEqual({ state: "waiting" });
    const send = { token: l.token, answers, callRequested: true };
    expect((await call(answer, send)).body).toEqual({ state: "saved" });
    expect((await call(answer, send)).body).toEqual({ state: "answered" });
    expect((await call(open, { token: l.token })).body).toEqual({ state: "answered" });
    expect((await call(results, { key: l.key })).body).toMatchObject({
      state: "answered", answers, callRequested: true,
    });
    expect((await call(remove, { key: l.key })).body).toEqual({ deleted: true });
    expect((await call(open, { token: l.token })).body).toEqual({ state: "closed" });
    expect((await call(answer, send)).body).toEqual({ state: "closed" });
    expect((await query("select * from answers a left join links l on l.id = a.link_id where l.id is null"))).toEqual([]);
  });

  it("keep only the first of two answers sent at the same moment", async () => {
    const l = newLink();
    await call(create, l.body);
    const both = await Promise.all(
      ["₹1", "₹2"].map((text) =>
        call(answer, { token: l.token, answers: [{ decision: "budget", text }], callRequested: false })
      )
    );
    expect(both.map((b) => b.body.state).sort()).toEqual(["answered", "saved"]);
  });

  it("refuse everything once expired, and erase it", async () => {
    const l = newLink();
    await call(create, l.body);
    await query("update links set expires_at = now() - interval '1 minute' where client_hash = decode($1,'hex')", [l.body.clientHash]);
    expect((await call(open, { token: l.token })).body).toEqual({ state: "closed" });
    expect((await call(answer, { token: l.token, answers, callRequested: false })).body).toEqual({ state: "closed" });
    await call(create, newLink().body);
    expect(await query("select 1 from links where client_hash = decode($1,'hex')", [l.body.clientHash])).toEqual([]);
  });

  it("do not let one secret do the other's work", async () => {
    const l = newLink();
    await call(create, l.body);
    expect((await call(results, { key: l.token })).body).toEqual({ state: "gone" });
    expect((await call(open, { token: l.key })).body).toEqual({ state: "closed" });
    await call(remove, { key: l.token });
    expect((await call(open, { token: l.token })).body.state).toBe("open");
  });

  it("cannot be taken over by reusing a fingerprint", async () => {
    const l = newLink();
    await call(create, l.body);
    expect((await call(create, l.body)).status).toBe(200);
    const thief = newLink();
    expect((await call(create, { ...thief.body, clientHash: l.body.clientHash })).status).toBe(400);
    expect((await call(results, { key: thief.key })).body).toEqual({ state: "gone" });
  });

  it("take only answers to what was asked, in the right shape", async () => {
    const l = newLink();
    await call(create, l.body);
    const send = (list: object[]) => call(answer, { token: l.token, answers: list, callRequested: false });
    expect((await send([{ decision: "approver", text: "me" }])).status).toBe(400);
    expect((await send([{ decision: "budget", text: "x".repeat(2001) }])).status).toBe(400);
    expect((await send([...answers, ...answers])).status).toBe(400);
    expect((await send([])).status).toBe(400);
    expect((await call(open, { token: "' or 1=1 --" })).status).toBe(400);
    expect((await call(open, { token: l.token })).body.state).toBe("open");
  });

  it("store text as text, whatever it contains", async () => {
    const nasty = "'); drop table links; -- <script>alert(1)</script>";
    const l = newLink({ title: nasty });
    await call(create, l.body);
    expect((await call(open, { token: l.token })).body.title).toBe(nasty);
    await call(answer, { token: l.token, answers: [{ decision: "budget", text: nasty }], callRequested: false });
    expect((await call(results, { key: l.key })).body.answers[0].text).toBe(nasty);
  });

  it("are limited per visitor", async () => {
    const from = { "x-real-ip": "203.0.113.9" };
    for (let i = 0; i < 50; i++) await call(create, newLink().body, from);
    expect((await call(create, newLink().body, from)).status).toBe(429);
    expect((await call(create, newLink().body, { "x-real-ip": "203.0.113.10" })).status).toBe(200);
  });

  it("keep no readable secret in the database or the log", async () => {
    const l = newLink();
    await call(create, l.body);
    await call(answer, { token: l.token, answers, callRequested: false });
    const dump = JSON.stringify(await query("select *, encode(client_hash,'hex') c, encode(owner_hash,'hex') o from links"));
    expect(dump).not.toContain(l.token);
    expect(dump).not.toContain(l.key);
    const logged = JSON.stringify(log.mock.calls);
    for (const text of [l.token, l.key, "50,000", "Clinic"]) expect(logged).not.toContain(text);
  });
});

describe("what the server accepts", () => {
  it("refuses other websites, other formats, broken and oversized input", async () => {
    const l = newLink();
    expect((await call(create, l.body, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await call(create, l.body, { origin: "https://evil.example" })).status).toBe(403);
    expect((await call(create, l.body, { origin: "http://app.test" })).status).toBe(200);
    expect((await call(create, l.body, { "content-type": "text/plain" })).status).toBe(415);
    expect((await call(create, "{broken")).status).toBe(400);
    expect((await call(open, { token: "a".repeat(5000) })).status).toBe(413);
    expect((await call(read, { text: "x".repeat(8001), topics: [] })).status).toBe(400);
    expect((await call(open, { token: l.token })).headers.get("cache-control")).toBe("no-store");
  });
});

describe("rewording the client's questions", () => {
  const questions = [
    { decision: "approver", question: "Who has the final say and approves the work?", quotes: [] },
    { decision: "budget", question: 'You mentioned "around ₹45,000". What is your budget?', quotes: ["around ₹45,000"] },
  ];
  const reply = (q: unknown[]) => ({ content: JSON.stringify({ q }) });

  it("uses only what passes the rules, one question at a time", async () => {
    replies = [reply([
      ["approver", "Who will give the final yes?"],
      ["budget", "Is ₹90,000 all right?"],
      ["deadline", "When do you need it?"],
      ["approver", "Who is the boss?"],
      "nonsense",
    ])];
    const r = await call(reword, { questions });
    expect(r.body).toEqual({ words: { approver: "Who will give the final yes?" } });
  });

  it("falls back to the prepared questions without an error", async () => {
    replies = [{ status: 401 }];
    expect((await call(reword, { questions })).body).toEqual({ words: {} });
    process.env.AI_ENABLED = "false";
    expect((await call(reword, { questions })).body).toEqual({ words: {} });
    expect((await call(reword, { questions: [] })).status).toBe(400);
  });
});

describe("reading with AI", () => {
  const text = "Need a clinic website.\nBudget is ₹60,000, maybe more.";
  const budget = { line: 2, quote: "₹60,000", decision: "budget", reading: "stated", label: "₹60,000" };

  it("returns what the model found, and sends the message as data", async () => {
    replies = [findings([budget])];
    const r = await call(read, { text, topics: [{ id: "custom:1", title: "Colours" }] });
    expect(r.body).toEqual({ source: "ai", findings: [budget] });
    expect(asked[0]).toMatchObject({ model: "glm-4.6v-flash", auth: "Bearer test-key", thinking: { type: "disabled" } });
    const messages = asked[0].messages as Array<{ role: string; content: string }>;
    expect(messages[0].content).not.toContain("60,000");
    expect(messages[1].content).toContain("custom:1: Colours");
    expect(messages[1].content).toContain("2| Budget is ₹60,000, maybe more.");
  });

  it("throws away invented quotes and unknown topics, and mends a wrong line number", () => {
    const topics = new Set(["budget", "deadline"]);
    const check = (list: F[]) => checkFindings(short(list), text, topics);
    expect(check([budget, { ...budget, quote: "₹90,000" }])).toEqual([budget]);
    expect(check([budget, { ...budget, decision: "status" }])).toEqual([budget]);
    expect(check([{ ...budget, line: 1 }])).toEqual([budget]);
    expect(check([budget, budget])).toEqual([budget]);
    expect(checkFindings({ f: [["the line itself", "₹60,000", "budget", "?"], 7, []] }, text, topics)).toEqual([
      { ...budget, reading: "vague" },
    ]);
    expect(check([{ ...budget, quote: "invented" }])).toBeNull();
    expect(check([])).toEqual([]);
    expect(checkFindings("no", text, topics)).toBeNull();
  });

  it("tries again after a fault or a broken reply, with the other model in turn", async () => {
    process.env.AI_MODEL = "glm-4.7-flash";
    replies = [{ status: 429, body: { error: { code: "1305" } } }, { content: "Sure!" }, {
      content: "```json\n" + findings([budget]).content + "\n```",
    }];
    expect((await call(read, { text, topics: [] })).body.source).toBe("ai");
    expect(asked.map((a) => a.model)).toEqual(["glm-4.6v-flash", "glm-4.5-flash", "glm-4.7-flash"]);
    delete process.env.AI_MODEL;
  });

  it("uses only the models that were chosen when they are from another provider", async () => {
    process.env.AI_MODEL = "other-model";
    process.env.AI_BACKUP_MODEL = "other-backup";
    replies = [{ status: 503 }, { status: 503 }, findings([budget])];
    await call(read, { text, topics: [] });
    expect(asked.map((a) => a.model)).toEqual(["other-model", "other-backup", "other-model"]);
    delete process.env.AI_MODEL;
    delete process.env.AI_BACKUP_MODEL;
  });

  it("waits for its turn, gives up after six tries and falls back", async () => {
    replies = Array.from({ length: 7 }, () => ({ status: 429, body: { error: { code: "1302" } } }));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      let over = false;
      const reply = call(read, { text, topics: [] }).finally(() => (over = true));
      while (!over) {
        await new Promise((done) => setImmediate(done));
        await vi.advanceTimersByTimeAsync(500);
      }
      expect((await reply).body).toEqual({ source: "basic", findings: [] });
      expect(replies).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  }, 15_000);

  it("leaves out an option the model refuses", async () => {
    process.env.AI_MODEL = "glm-4-single";
    replies = [{ status: 400 }, findings([budget])];
    expect((await call(read, { text, topics: [] })).body.source).toBe("ai");
    expect(asked[0]).toHaveProperty("thinking");
    expect(asked[1]).not.toHaveProperty("thinking");
    delete process.env.AI_MODEL;
  });

  it("does not ask again with a wrong key or an empty account", async () => {
    for (const r of [{ status: 401 }, { status: 429, body: { error: { code: "1113" } } }]) {
      asked = [];
      replies = [r, findings([budget])];
      expect((await call(read, { text, topics: [] })).body.source).toBe("basic");
      expect(asked).toHaveLength(1);
    }
  });

  it("never sends passwords or card numbers to the provider", async () => {
    replies = [findings([budget])];
    const r = await call(read, { text: `${text}\nthe password: hunter22`, topics: [] });
    expect(r.body.source).toBe("basic");
    expect(asked).toHaveLength(0);
  });

  it("stops at the daily limit and at the off switch, without an error", async () => {
    process.env.AI_DAILY_CALLS = "2";
    replies = [findings([budget]), findings([budget]), findings([budget])];
    const sources = [];
    for (let i = 0; i < 3; i++) sources.push((await call(read, { text, topics: [] })).body.source);
    expect(sources).toEqual(["ai", "ai", "basic"]);
    process.env.AI_ENABLED = "false";
    delete process.env.AI_DAILY_CALLS;
    expect((await call(read, { text, topics: [] })).body.source).toBe("basic");
  });

  it("writes none of the message to the log", async () => {
    replies = [{ status: 401 }];
    await call(read, { text, topics: [] });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/60,000|clinic|test-key/);
  });
});
