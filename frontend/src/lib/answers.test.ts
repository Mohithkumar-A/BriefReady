import { describe, expect, it } from "vitest";
import { deriveProject } from "./derive";
import { formatBriefMarkdown } from "./format";
import { ingestFindingInputs } from "./rules";
import { at, decision, makeMessage, makeProject, withChoice } from "./testing";

describe("answers people give are kept", () => {
  it("an answer typed into the brief settles the line and reaches the copy", () => {
    const p = withChoice(makeProject("Build a modern website quickly"), {
      type: "edit_brief_line", decision: "definition_of_done", text: "Works on phones",
    });
    const d = deriveProject(p);
    expect(decision(d, "definition_of_done").status).toBe("confirmed");
    expect(formatBriefMarkdown(p, d)).toContain("**What counts as finished:** Works on phones");
    expect(d.counts.highOpen).toBe(deriveProject(makeProject("Build a modern website quickly")).counts.highOpen - 1);
  });

  it("clearing a line brings the client's words back", () => {
    let p = makeProject("Need 5 pages");
    p = withChoice(p, { type: "edit_brief_line", decision: "pages", text: "Six pages" });
    expect(decision(deriveProject(p), "pages").briefLine).toBe("Six pages");
    p = withChoice(p, { type: "edit_brief_line", decision: "pages", text: "" }, 6);
    expect(decision(deriveProject(p), "pages").briefLine).toBe("5 pages");
  });

  it("every agreed feature is in the line and in the copy", () => {
    const p = makeProject("We need a contact form and WhatsApp button.");
    const d = deriveProject(p);
    expect(decision(d, "features").briefLine).toBe("contact form and WhatsApp button");
    expect(formatBriefMarkdown(p, d)).toContain("contact form and WhatsApp button");
  });

  it("something ruled out by hand is listed as out of scope", () => {
    const p = withChoice(makeProject("Need 5 pages"), {
      type: "set_status", decision: "hosting_accounts", status: "ruled_out", actor: "freelancer",
    });
    const d = deriveProject(p);
    expect(d.exclusions.map((x) => x.decision)).toEqual(["hosting_accounts"]);
    expect(formatBriefMarkdown(p, d)).toContain("**Hosting and accounts:** not included");
  });

  it("the client's answer settles an earlier disagreement", () => {
    const p = withChoice(makeProject("5 pages. No wait, 8 pages."), {
      type: "client_confirm_answer", decision: "pages", answerText: "8 pages",
    });
    const d = deriveProject(p);
    expect(d.openConflicts).toHaveLength(0);
    expect(decision(d, "pages")).toMatchObject({ status: "confirmed", briefLine: "8 pages", sourceBadge: "Confirmed by the client" });
  });

  it("a later message that disagrees with an answer reopens it, and either side can win", () => {
    let p = makeProject("Hello", "Actually make it 8 pages");
    p = withChoice(p, { type: "client_confirm_answer", decision: "pages", answerText: "5 pages" }, 5);
    const c = deriveProject(p).openConflicts[0];
    expect([c.findingA.quote, c.findingB.quote]).toEqual(["5 pages", "8 pages"]);
    const keep = (side: "a" | "b") =>
      decision(
        deriveProject(
          withChoice(p, {
            type: "resolve_conflict", decision: "pages", resolution: side === "a" ? "keep_a" : "keep_b",
            keepFindingId: side === "a" ? c.findingA.id : c.findingB.id,
            supersededFindingId: side === "a" ? c.findingB.id : c.findingA.id,
          }, 20)
        ),
        "pages"
      );
    expect(keep("a")).toMatchObject({ status: "confirmed", briefLine: "5 pages" });
    expect(keep("b")).toMatchObject({ status: "confirmed", briefLine: "8 pages" });
  });

  it("leaving one disagreement open does not hide the next", () => {
    let p = makeProject("5 pages.\n8 pages.", "Or 12 pages.");
    const first = deriveProject(p).openConflicts[0];
    p = withChoice(p, {
      type: "resolve_conflict", decision: "pages", resolution: "keep_tbc",
      findingIds: [first.findingA.id, first.findingB.id],
    }, 5);
    expect(deriveProject(p).openConflicts).toHaveLength(1);
  });

  it("what a person marks by hand is what they get", () => {
    const m = makeMessage("Something modern with a gallery");
    const mark = (reading: "stated" | "vague" | "ruled_out") => {
      const p = makeProject("Something modern with a gallery");
      p.findings = ingestFindingInputs(
        [{ line: 1, quote: "modern", decision: "look_and_feel", reading, label: "modern" }],
        m, "manual", () => "x"
      ).stored;
      return decision(deriveProject(p), "look_and_feel").status;
    };
    expect([mark("stated"), mark("vague"), mark("ruled_out")]).toEqual(["confirmed", "unclear", "ruled_out"]);
  });

  it("questions the freelancer picks are asked, at most five", () => {
    const p = withChoice(makeProject("Build a modern website quickly"), {
      type: "ask_client", decision: "budget", include: true,
    });
    const d = deriveProject(p);
    expect(d.topQuestions.map((q) => q.decision)).toEqual(["budget"]);
    expect(d.openQuestions.length).toBeGreaterThan(5);
    expect(at(1) > at(0)).toBe(true);
  });
});

describe("a disagreement that appears after the questions were chosen", () => {
  it("joins the questions, and names our own answer as ours", () => {
    let p = makeProject("Hello", "Actually make it 8 pages");
    p = withChoice(p, { type: "set_status", decision: "pages", status: "confirmed", value: "5 pages", actor: "freelancer" }, 4);
    p = withChoice(p, { type: "ask_client", decision: "budget", include: true }, 5);
    const d = deriveProject(p);
    expect(d.topQuestions.map((q) => q.decision)).toEqual(["pages", "budget"]);
    expect(d.topQuestions[0].question).toBe('We noted "5 pages", but you also said "8 pages". Which one is right?');
  });
});

describe("picking one of two answers", () => {
  it("settles the point even when the client wrote maybe, and remembers the other", () => {
    let p = makeProject("5 pages should be fine, actually maybe make it 8 pages");
    const c = deriveProject(p).openConflicts[0];
    p = withChoice(p, {
      type: "resolve_conflict", decision: "pages", resolution: "keep_b", note: "Asked on the phone",
      keepFindingId: c.findingB.id, supersededFindingId: c.findingA.id,
      findingIds: [c.findingA.id, c.findingB.id],
    });
    const d = decision(deriveProject(p), "pages");
    expect(d).toMatchObject({ status: "confirmed", briefLine: "8 pages" });
    expect(d.conflict).toMatchObject({ resolved: true, resolution: "keep_b", resolutionNote: "Asked on the phone" });
  });

  it("a launch that cannot happen before the photos needs a date, not a pick", () => {
    let p = makeProject("Can we launch next week? We are waiting on photos next month");
    const [c] = deriveProject(p).openConflicts;
    expect(c.acrossTopics).toBe(true);
    p = withChoice(p, { type: "set_status", decision: "deadline", status: "confirmed", value: "31 January", actor: "freelancer" });
    expect(deriveProject(p).openConflicts).toHaveLength(0);
    expect(decision(deriveProject(p), "deadline").briefLine).toBe("31 January");
  });
});
