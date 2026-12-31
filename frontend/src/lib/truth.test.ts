import { describe, expect, it } from "vitest";
import { deriveProject } from "./derive";
import { formatBriefMarkdown } from "./format";
import { distinctPhrases } from "./text";
import { at, decision, makeProject, review, withChoice } from "./testing";

/** The worst mistake is to call something confirmed that the client did not firmly say. */
const point = (text: string, topic: string) => decision(review(text), topic);

describe("a no is never a yes", () => {
  it.each([
    ["The blog isn't needed.", "ruled_out"],
    ["Online payments aren't required.", "ruled_out"],
    ["Login is unnecessary.", "ruled_out"],
    ["Please remove the blog.", "ruled_out"],
    ["We cannot afford online payments.", "ruled_out"],
    ["Do not build a login.", "ruled_out"],
    ["Don't put a chatbot on it.", "ruled_out"],
    ["blog mat banao", "ruled_out"],
    ["blog vendam", "ruled_out"],
    ["We don't have a blog.", "unclear"],
    ["We need a blog (not now)", "ruled_out"],
  ])("%s", (text, status) => {
    expect(point(text, "features").status).toBe(status);
  });

  it("in other topics too", () => {
    expect(point("We want a mobile app, not a website", "deliverable").briefLine).toBe("mobile app");
    expect(point("Budget is not ₹50,000", "budget").status).toBe("unclear");
    expect(point("We can't spend ₹50,000", "budget").status).toBe("unclear");
    expect(point("Not before 20 January", "deadline").status).toBe("unclear");
    expect(point("It can't be ready by 20 January", "deadline").status).toBe("unclear");
  });

  it("but a reminder is still a yes", () => {
    expect(point("Don't forget the contact form.", "features").status).toBe("confirmed");
    expect(point("We need not only a blog but also a contact form.", "features").status).toBe("confirmed");
  });
});

describe("doubt, questions and remarks about others stay open", () => {
  it.each([
    "We may need online booking.",
    "We want a blog sometime next year.",
    "I am considering a blog.",
    "Online booking can wait.",
    "We need a blog after launch.",
    "We want live chat in the next phase.",
    "Live chat in phase two.",
    "Is online booking possible",
    "How much for online booking.",
    "Tell me if live chat is worth it",
    "Our old site had a blog and live chat.",
    "My competitor has online booking.",
  ])("%s", (text) => {
    expect(point(text, "features").status).toBe("unclear");
  });

  it("what they have already is not what they ask for", () => {
    expect(point("We already have a website.", "deliverable").status).toBe("unclear");
    expect(point("6 months of support after launch please", "post_launch_support").status).toBe("confirmed");
  });
});

describe("numbers are read whole", () => {
  it.each([
    ["Budget is ₹3 crores", "budget", "₹3 crores"],
    ["Budget is 2 crore", "budget", "2 crore"],
    ["We need 5-7 pages", "pages", "5-7 pages"],
    ["We need 5 to 7 pages", "pages", "5 to 7 pages"],
    ["We need eleven pages", "pages", "eleven pages"],
  ])("%s", (text, topic, expected) => {
    expect(point(text, topic)).toMatchObject({ status: "confirmed", briefLine: expected });
  });

  it("and what comes in is not what goes out", () => {
    expect(point("We earn ₹5 lakh a month.", "budget").status).toBe("missing");
    expect(point("Our monthly rent is ₹40,000.", "budget").status).toBe("missing");
  });
});

describe("a date is a deadline only when it says so", () => {
  it.each([
    "We started on 5 March 2019.",
    "I am on leave from 5 March.",
    "Launch by 20 January 2020.",
  ])("%s", (text) => {
    expect(point(text, "deadline").status).not.toBe("confirmed");
  });
  it.each(["We want to go live by 20 January", "Deadline: 20 January", "Launch 20 Jan", "Must be ready on 5 March"])(
    "%s",
    (text) => expect(point(text, "deadline").status).toBe("confirmed")
  );
});

describe("clashes", () => {
  const clash = (...texts: string[]) => {
    const c = review(...texts).openConflicts[0];
    return c && [c.findingA.quote, c.findingB.quote];
  };
  it("a yes and a no to the same thing", () => {
    expect(clash("We need online booking", "No online booking please")).toEqual(["online booking", "no online booking"]);
    expect(clash("We need a blog and login", "No blog")).toEqual(["blog", "no blog"]);
    expect(clash("We need a contact form", "No blog")).toBeUndefined();
  });

  it("keeping one side of it leaves the other features alone", () => {
    const p = makeProject("We need online booking and a contact form", "No online booking please");
    const c = deriveProject(p).openConflicts[0];
    const keep = (kept: string, gone: string, resolution: "keep_a" | "keep_b") =>
      decision(
        deriveProject(
          withChoice(p, {
            type: "resolve_conflict", decision: "features", resolution,
            keepFindingId: kept, supersededFindingId: gone, findingIds: [c.findingA.id, c.findingB.id],
          }, 9)
        ),
        "features"
      ).briefLine;
    expect(keep(c.findingB.id, c.findingA.id, "keep_b")).toBe("contact form");
    expect(keep(c.findingA.id, c.findingB.id, "keep_a")).toBe("online booking and contact form");
  });

  it("the year, the currency and words for numbers count", () => {
    expect(clash("Launch by 20 January 2027", "Launch by 20 January 2028")).toBeTruthy();
    expect(clash("Budget is ₹50,000", "Budget is $50,000")).toBeTruthy();
    expect(clash("Finish within two weeks", "Finish within three weeks")).toBeTruthy();
    expect(clash("We need 5 pages", "We need eleven pages")).toBeTruthy();
    expect(clash("We need 5-7 pages", "We need 6 pages")).toBeUndefined();
    expect(clash("A single page", "Just one page")).toBeUndefined();
    expect(clash("Budget is ₹50,000", "Budget is Rs 50000")).toBeUndefined();
  });
});

describe("what a client answers", () => {
  const answered = (answerText: string) =>
    withChoice(makeProject("We need a website"), { type: "client_confirm_answer", decision: "deadline", answerText });

  it.each(["I don't know", "Not sure yet, maybe March", "You decide", "no idea", "Not decided"])("%s", (text) => {
    const d = decision(deriveProject(answered(text)), "deadline");
    expect(d.status).toBe("unclear");
    expect(d.quotes).toContain(text);
  });

  it("a firm answer still settles the point", () => {
    expect(decision(deriveProject(answered("20 Feb 2027")), "deadline").status).toBe("confirmed");
  });

  it("a wish that comes after an answer is not lost", () => {
    const p = withChoice(makeProject("We need a website"), {
      type: "client_confirm_answer", decision: "features", answerText: "Contact form",
    }, 1);
    const later = makeProject("We need a website", "Also we need live chat and login");
    const both = {
      ...later,
      choices: p.choices,
      findings: later.findings.map((f) => (f.messageId === later.messages[1].id ? { ...f, createdAt: at(30) } : f)),
    };
    const d = decision(deriveProject(both), "features");
    expect(d.briefLine).toBe("Contact form");
    expect(d.alsoUnclear).toEqual(expect.arrayContaining(["live chat", "login"]));
  });
});

it("a topic marked by hand is shown even when nothing else mentions it", () => {
  const p = makeProject("We need a website with a request form");
  const m = p.messages[0];
  const found = { ...p.findings[0], id: "hand", messageId: m.id, line: 1, quote: "request form", startOffset: 25, endOffset: 37, decision: "booking_mode", origin: "manual" as const, reading: "stated" as const, displayLabel: "request form" };
  expect(decision(deriveProject({ ...p, findings: [...p.findings, found] }), "booking_mode").status).toBe("confirmed");
});

describe("one thing is listed once", () => {
  it("does not list booking beside book an appointment, in the brief or the checklist", () => {
    const derived = review(
      "Patients should be able to book an appointment and we need a map.\nWe can go up to ₹90,000 if booking is included."
    );
    const features = derived.decisions.find((d) => d.id === "features");
    expect(features?.briefLine).toBe("book an appointment and map");
    expect(derived.checklist.filter((c) => /^book/i.test(c.label))).toHaveLength(1);
  });

  it("keeps booking when nothing else says it", () => {
    expect(distinctPhrases(["booking", "map"])).toEqual(["booking", "map"]);
    expect(distinctPhrases(["booking", "facebook page"])).toEqual(["booking", "facebook page"]);
    expect(distinctPhrases(["booking", "book a table"])).toEqual(["book a table"]);
  });
});

describe("a reader who sees the brief for the first time", () => {
  const brief = (text: string) => {
    const project = makeProject(text);
    return formatBriefMarkdown(project, deriveProject(project));
  };
  const text =
    "We need a website with 5 pages.\nActually 8 pages.\nWe don't need a blog.\nBudget is ₹45,000.\nI will send all the text and photos.";

  it("learns first what is clear and what is open", () => {
    const md = brief(text);
    expect(md).toMatch(/\*\*At a glance:\*\* \d+ points? (?:is|are) clear, \d+ (?:is|are) still open and 1 thing is not included\./);
    expect(md.indexOf("**Still open:**")).toBeLessThan(md.indexOf("## 1."));
  });

  it("is told plainly about clashes, exclusions and who is speaking", () => {
    const md = brief(text);
    expect(md).toContain('the client gave two answers: "5 pages" and "8 pages"');
    expect(md).toContain('- "blog": the client does not want this');
    expect(md).toContain("(Quoted from the request, the client is speaking)");
  });

  it("does not read the same words twice", () => {
    expect(brief(text)).toContain("- **Budget:** ₹45,000 (Quoted from the request)\n");
  });
});
