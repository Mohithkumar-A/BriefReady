import { describe, expect, it } from "vitest";
import { buildEscalationPlan, MAX_QUESTIONS } from "./ask-plan";
import { deriveProject } from "./derive";
import { SAMPLE_REQUESTS } from "./samples";
import { Project } from "./schema";
import { makeProject, withChoice } from "./testing";

const plan = (p: Project) => buildEscalationPlan(p, deriveProject(p));
const reasonOf = (p: Project, id: string) =>
  plan(p).callItems.find((q) => q.decision.id === id)?.reason;

describe("asking in stages", () => {
  it("covers every open point exactly once, whatever the message", () => {
    const texts = [...SAMPLE_REQUESTS.map((s) => s.text), "hello", "we need a website"];
    for (const text of texts) {
      const p = makeProject(text);
      const { quickItems, callItems, conflictItems, visualDecision, totalOpen } = plan(p);
      const ids = [
        ...quickItems.flatMap((q) => (q.with ? [q.decision.id, q.with.id] : [q.decision.id])),
        ...callItems.map((q) => q.decision.id),
        ...conflictItems.map((c) => c.decision),
        ...(visualDecision ? [visualDecision.id] : []),
      ].sort();
      expect(ids).toEqual(deriveProject(p).openQuestions.map((q) => q.decision).sort());
      expect(totalOpen).toBe(ids.length);
      expect(quickItems.length).toBeLessThanOrEqual(MAX_QUESTIONS);
    }
  });

  it("keeps clashing answers and points with several parts for the call", () => {
    const p = makeProject("We need 5 pages.\nActually make it 8 pages.");
    expect(plan(p).conflictItems.map((c) => c.decision)).toEqual(["pages"]);
    expect(reasonOf(p, "definition_of_done")).toBe("Needs detail");
  });

  it("asks about the look with sketches, and only on design work", () => {
    const p = makeProject("We need a website");
    expect(plan(p).visualDecision?.id).toBe("look_and_feel");
    expect(plan({ ...p, isDesignWork: false }).visualDecision).toBeNull();
    expect(reasonOf({ ...p, isDesignWork: false }, "look_and_feel")).toBe("Needs detail");
  });

  it("moves everything still open to the call once a reply is in", () => {
    const { quickItems, callItems } = plan(makeProject("We need a website", "Budget is Rs 40,000"));
    expect(quickItems).toEqual([]);
    expect(callItems.some((q) => q.decision.id === "budget")).toBe(false);
    expect(callItems.find((q) => q.decision.id === "deadline")?.reason).toBe("Still open");
  });

  it("joins related topics when there are too many questions, and only then", () => {
    const few = makeProject(
      "We need a website with 5 pages by 20 January 2027. Budget is ₹50,000. Dr. Nair will approve."
    );
    expect(plan(few).quickItems.some((q) => q.with)).toBe(false);
    let p = makeProject("Hello");
    const ask = (id: string) => {
      p = withChoice(p, { type: "ask_client", decision: id, include: true });
    };
    ["goal_audience", "features", "budget", "deadline", "hosting_accounts", "definition_of_done", "approver"].forEach(ask);
    const { quickItems, callItems, totalOpen } = plan(p);
    expect(quickItems).toHaveLength(MAX_QUESTIONS);
    const pairs = quickItems.flatMap((q) => (q.with ? [`${q.decision.id}+${q.with.id}`] : []));
    expect(pairs.sort()).toEqual(["definition_of_done+approver", "goal_audience+features"]);
    const covered = quickItems.flatMap((q) => [q.decision.id, ...(q.with ? [q.with.id] : [])]);
    expect(covered.filter((id) => callItems.some((c) => c.decision.id === id))).toEqual([]);
    expect(totalOpen).toBe(deriveProject(p).openQuestions.length);
    p = withChoice(p, { type: "route_to_call", decision: "features", direct: true });
    expect(plan(p).quickItems.some((q) => q.with?.id === "features")).toBe(false);
  });

  it("always gives a question the freelancer chose a place in the message", () => {
    const p = withChoice(makeProject("We need a website"), {
      type: "ask_client",
      decision: "definition_of_done",
      include: true,
    });
    expect(plan(p).quickItems.map((q) => q.decision.id)).toContain("definition_of_done");
  });
});
