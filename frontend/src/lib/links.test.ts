// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addFindings, applyClientAnswers } from "@/components/useProjectActions";
import { readText } from "./api";
import { buildEscalationPlan } from "./ask-plan";
import { deriveProject } from "./derive";
import { clearTabData, readDraft, writeDraft } from "./drafts";
import { ClientLink, Project } from "./schema";
import { decision, makeProject, withChoice } from "./testing";
import { STORAGE_KEY, workspace } from "./workspace";

const link: ClientLink = {
  id: "lnk1",
  tokenPreview: "abcdef...1234",
  tokenHash: "h",
  questionDecisions: ["budget"],
  includeSketches: false,
  createdAt: "2026-12-30T10:00:00.000Z",
  expiresAt: "2999-01-01T00:00:00.000Z",
  revokedAt: null,
  submittedAt: null,
};

function open(change: Partial<ClientLink> = {}): Project {
  const p = { ...makeProject("Need a website"), clientLinks: [{ ...link, ...change }] };
  workspace.update(() => ({ version: 1, activeProjectId: p.id, projects: [p] }));
  return p;
}
const saved = () => workspace.getSnapshot().store.projects[0];
const send = (p: Project, text = "₹50,000", callRequested = false) =>
  applyClientAnswers(p.id, link.id, {
    answers: text ? [{ decision: "budget", text }] : [],
    callRequested,
    submittedAt: "2026-12-31T10:00:00.000Z",
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  workspace.reset();
});
afterEach(() => vi.unstubAllGlobals());

describe("answers collected from a client link", () => {
  it("are put in once, even when two looks bring the same ones", () => {
    const p = open();
    expect(send(p)).toBe(true);
    expect(send(p, "₹1")).toBe(false);
    expect(decision(deriveProject(saved()), "budget")).toMatchObject({
      briefLine: "₹50,000", sourceBadge: "Confirmed by the client",
    });
  });

  it("are not put in after another tab already did", () => {
    const p = open();
    const other = { ...p, clientLinks: [{ ...link, submittedAt: "2026-12-31T00:00:00.000Z" }] };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, activeProjectId: p.id, projects: [other] })
    );
    expect(send(p)).toBe(false);
  });

  it("are ignored for a link the freelancer deleted", () => {
    expect(send(open({ revokedAt: "2026-12-31T00:00:00.000Z" }))).toBe(false);
    expect(saved().choices).toEqual([]);
  });

  it("send skipped questions to the call sheet when a call was asked for", () => {
    const p = open({ includeSketches: true });
    send(p, "", true);
    const routed = saved().choices.flatMap((c) => (c.type === "route_to_call" ? [c.decision] : []));
    expect(routed).toEqual(["budget", "look_and_feel"]);
    expect(saved().clientLinks[0].clientNote).toContain("requested a call");
  });

  it("count for both topics of a joined question", () => {
    const p = open({ questionDecisions: ["goal_audience"], joined: { goal_audience: "features" } });
    applyClientAnswers(p.id, link.id, {
      answers: [{ decision: "goal_audience", text: "Families, to book a visit" }],
      callRequested: true,
      submittedAt: "2026-12-31T10:00:00.000Z",
    });
    const d = deriveProject(saved());
    for (const id of ["goal_audience", "features"]) {
      expect(decision(d, id)).toMatchObject({
        briefLine: "Families, to book a visit", sourceBadge: "Confirmed by the client",
      });
    }
    expect(saved().choices.some((c) => c.type === "route_to_call")).toBe(false);
  });

  it("stay when the answered link is deleted, and the round stays finished", () => {
    const p = open();
    send(p);
    const after = saved();
    after.clientLinks[0].revokedAt = "2026-12-31T00:00:00.000Z";
    const d = deriveProject(after);
    expect(decision(d, "budget").status).toBe("confirmed");
    expect(buildEscalationPlan(after, d).hasSubmittedLink).toBe(true);
  });
});

describe("the question round", () => {
  it("does not end with a reply that answers nothing", () => {
    const thanks = makeProject("Need a website", "ok thanks");
    expect(buildEscalationPlan(thanks, deriveProject(thanks)).hasFollowUpReply).toBe(false);
    const real = makeProject("Need a website", "Budget is ₹60,000");
    expect(buildEscalationPlan(real, deriveProject(real)).hasFollowUpReply).toBe(true);
  });

  it("a settled point moved to the call is open again", () => {
    let p = makeProject("Need a website. Budget is ₹60,000");
    expect(decision(deriveProject(p), "budget").status).toBe("confirmed");
    p = withChoice(p, {
      type: "set_status", decision: "budget", status: "unclear", actor: "freelancer",
    });
    const d = deriveProject(p);
    expect(decision(d, "budget").status).toBe("unclear");
    const { quickItems, callItems } = buildEscalationPlan(p, d);
    expect([...quickItems, ...callItems].map((q) => q.decision.id)).toContain("budget");
  });
});

describe("reading a message", () => {
  const text = "Need a clinic website. Budget is ₹60,000";
  const reply = (body: object, ok = true) =>
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));

  const say = (quote: string, decision: string, reading = "stated") => ({
    line: 1, quote, decision, reading, label: quote,
  });

  it("adds what the word lists missed, and keeps their exact phrases", async () => {
    reply({
      source: "ai",
      findings: [
        say("Budget is ₹60,000", "budget"),
        say("Need a clinic", "goal_audience"),
        say("an invented quote", "deadline"),
      ],
    });
    const r = await readText(text);
    expect(r.source).toBe("ai");
    expect(r.findings.map((f) => f.quote)).toEqual(
      expect.arrayContaining(["clinic website", "₹60,000", "Need a clinic"])
    );
    expect(r.findings.map((f) => f.quote)).not.toContain("Budget is ₹60,000");
    expect(r.findings.map((f) => f.quote)).not.toContain("an invented quote");
  });

  it("does not let a phrase found later undo an answer already given", () => {
    const p = open();
    const id = p.messages[0].id;
    workspace.update((s) => ({
      ...s,
      projects: [withChoice(p, { type: "edit_brief_line", decision: "deliverable", text: "An app" })],
    }));
    expect(addFindings(p.id, id, [{ ...say("website", "deliverable"), reading: "stated" }])).toBe(1);
    expect(decision(deriveProject(saved()), "deliverable")).toMatchObject({ briefLine: "An app", conflict: null });
    expect(addFindings("gone", id, [])).toBeNull();
  });

  it("falls back to the word lists on any failure or empty result", async () => {
    const failures = [
      () => reply({}, false),
      () => reply({ nonsense: 1 }),
      () => reply({ source: "basic", findings: [] }),
      () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline")))),
    ];
    for (const fail of failures) {
      fail();
      const r = await readText(text);
      expect(r.source).toBe("basic");
      expect(r.findings.map((x) => x.quote)).toContain("₹60,000");
    }
  });

  it("keeps a message with a password in this browser", async () => {
    reply({});
    await readText(`${text} password: hunter22`);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("typing that is not saved yet", () => {
  it("survives a change of screen, and goes with its project", () => {
    writeDraft("proj_1.call", { budget: { value: "50000" } });
    writeDraft("proj_2.call", { budget: { value: "1" } });
    sessionStorage.setItem("briefready.link.proj_1", "http://x/c/secret");
    const undo = clearTabData("proj_1");
    expect(readDraft("proj_1.call", {})).toEqual({});
    expect(sessionStorage.getItem("briefready.link.proj_1")).toBeNull();
    expect(readDraft("proj_2.call", {})).toEqual({ budget: { value: "1" } });
    undo();
    expect(readDraft("proj_1.call", {})).toEqual({ budget: { value: "50000" } });
  });
});
