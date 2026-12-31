/**
 * Measures how well messages are read. Start the app, then: npm run eval
 * It uses the running app's /api/read, so the AI settings of that app apply.
 */
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { compareReadings, readBasic, Reading } from "@/lib/api";
import { deriveProject } from "@/lib/derive";
import { buildProject } from "@/lib/project";
import { ReadReply } from "@/lib/wire";
import { CASES as FIRST } from "./cases";
import { CASES as FRESH } from "./fresh";

const APP = process.env.EVAL_APP ?? "http://localhost:3947";
/** EVAL_SET=fresh measures the messages that were never used while building. */
const CASES = process.env.EVAL_SET === "fresh" ? FRESH : FIRST;
const HIGH = ["deliverable", "pages", "features", "deadline", "content_owner", "definition_of_done"];
const TOPICS = [...HIGH, "goal_audience", "look_and_feel", "budget", "hosting_accounts", "approver", "post_launch_support"];

async function ask(text: string) {
  const started = Date.now();
  const response = await fetch(`${APP}/api/read`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, topics: [] }),
  });
  const reply = ReadReply.parse(await response.json());
  return { reply, seconds: (Date.now() - started) / 1000 };
}

function score(readings: Map<string, Reading>) {
  const t = { topics: 0, right: 0, confirmed: 0, wrongConfirmed: 0, gaps: 0, gapsFound: 0, stated: 0, statedFound: 0, quotes: 0, realQuotes: 0 };
  const wrong: string[] = [];
  for (const c of CASES) {
    const reading = readings.get(c.id);
    if (!reading) continue;
    const project = buildProject(c.text, { reading });
    const d = deriveProject(project);
    for (const f of project.findings) {
      t.quotes++;
      if (c.text.split("\n")[f.line - 1]?.includes(f.quote)) t.realQuotes++;
    }
    for (const id of TOPICS) {
      const got = d.decisions.find((x) => x.id === id)?.status ?? "missing";
      const want = (c.expect[id] ?? "missing").split("|");
      t.topics++;
      if (want.includes(got)) t.right++;
      else wrong.push(`${c.id}: ${id} is ${got}, should be ${want.join(" or ")}`);
      if (got === "confirmed") {
        t.confirmed++;
        if (!want.includes("confirmed")) t.wrongConfirmed++;
      }
      const open = want.every((w) => w === "missing" || w === "unclear");
      if (HIGH.includes(id) && open) {
        t.gaps++;
        if (got === "missing" || got === "unclear") t.gapsFound++;
      }
      if (!want.includes("missing")) {
        t.stated++;
        if (got !== "missing") t.statedFound++;
      }
    }
  }
  const share = (a: number, b: number) => `${a} of ${b} (${((100 * a) / Math.max(1, b)).toFixed(1)}%)`;
  return {
    summary: {
      "topics judged right": share(t.right, t.topics),
      "confirmed but should not be": share(t.wrongConfirmed, t.confirmed),
      "high-priority gaps found": share(t.gapsFound, t.gaps),
      "mentioned topics noticed": share(t.statedFound, t.stated),
      "quotes really in the message": share(t.realQuotes, t.quotes),
    },
    wrong,
  };
}

it("measures both readers", async () => {
  const basic = new Map(CASES.map((c) => [c.id, readBasic(c.text)]));
  const both = new Map<string, Reading>();
  const seconds: number[] = [];
  let used = 0;
  for (const c of CASES) {
    const mine = basic.get(c.id)!;
    const { reply, seconds: s } = await ask(c.text);
    if (reply.source === "ai") {
      used++;
      seconds.push(s);
      const { added, doubted } = compareReadings(c.text, mine.findings, reply.findings);
      const careful = mine.findings.map((f) =>
        doubted.includes(f) ? { ...f, reading: "vague" as const } : f
      );
      both.set(c.id, { source: "ai", findings: [...careful, ...added] });
    } else both.set(c.id, mine);
    console.log(`${c.id}: ${reply.source} ${s.toFixed(1)}s, ${both.get(c.id)!.findings.length - mine.findings.length} added`);
  }
  seconds.sort((a, b) => a - b);
  const report = {
    messages: CASES.length,
    "AI answered": `${used} of ${CASES.length}`,
    "AI seconds, middle and slowest": [seconds[Math.floor(seconds.length / 2)], seconds.at(-1)],
    "built-in reader alone": score(basic),
    "both readers": score(both),
  };
  writeFileSync(process.env.EVAL_OUT ?? "eval-result.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}, 900_000);
