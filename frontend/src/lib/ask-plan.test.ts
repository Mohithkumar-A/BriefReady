import { describe, expect, it } from "vitest";
import { MAX_QUESTIONS, planAsk } from "./ask-plan";
import { deriveProject } from "./derive";
import { formatQuestionsForClient } from "./format";
import { SAMPLE_REQUESTS } from "./samples";
import { Project } from "./schema";
import { makeProject, withChoice } from "./testing";

const plan = (p: Project) => planAsk(p, deriveProject(p));
const reasonOf = (p: Project, id: string) => plan(p).talk.find((q) => q.decision === id)?.reason;

describe("asking in stages", () => {
  it("covers every open question exactly once, whatever the message", () => {
    const texts = [...SAMPLE_REQUESTS.map((s) => s.text), "hello", "we need a website"];
    for (const text of texts) {
      const p = makeProject(text);
      const { easy, talk } = plan(p);
      const ids = [...easy, ...talk].map((q) => q.decision).sort();
      expect(ids).toEqual(deriveProject(p).openQuestions.map((q) => q.decision).sort());
      expect(easy.length).toBeLessThanOrEqual(MAX_QUESTIONS);
    }
  });

  it("keeps clashing answers and points with several parts for the call", () => {
    const p = makeProject("We need 5 pages.\nActually make it 8 pages.");
    expect(reasonOf(p, "pages")).toBe("Two answers");
    expect(reasonOf(p, "definition_of_done")).toBe("Needs detail");
  });

  it("asks about the look with pictures, and only on design work", () => {
    const p = makeProject("We need a website");
    expect(plan(p).pictures).toBe(true);
    expect(plan({ ...p, isDesignWork: false }).pictures).toBe(false);
    expect(reasonOf({ ...p, isDesignWork: false }, "look_and_feel")).toBe("Needs detail");
  });

  it("moves everything still open to the call once a reply is in", () => {
    const { easy, talk, replied } = plan(makeProject("We need a website", "Budget is Rs 40,000"));
    expect(replied).toBe(true);
    expect(easy).toEqual([]);
    expect(talk.some((q) => q.decision === "budget")).toBe(false);
    expect(talk.find((q) => q.decision === "deadline")?.reason).toBe("Still open");
  });

  it("always gives a question the freelancer chose a place in the message", () => {
    const p = withChoice(makeProject("We need a website"), {
      type: "ask_client",
      decision: "definition_of_done",
      include: true,
    });
    expect(plan(p).easy.map((q) => q.decision)).toContain("definition_of_done");
  });

  it("adds the link to the message only when there is one", () => {
    const q = [{ question: "By when?" }];
    expect(formatQuestionsForClient(q)).not.toContain("http");
    expect(formatQuestionsForClient(q, { url: "https://x.test/c/1", pictures: true })).toMatch(
      /three pictures to look at: https:\/\/x\.test\/c\/1$/
    );
    expect(formatQuestionsForClient([], { url: "https://x.test/c/1", pictures: true })).toContain("https://x.test/c/1");
  });
});
