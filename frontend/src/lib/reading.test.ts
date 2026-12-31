import { describe, expect, it } from "vitest";
import { compareReadings, readBasic } from "./api";
import { titleFrom } from "./project";
import { decision, review } from "./testing";

/** Every case here was seen to go wrong in a real message. */
const quotes = (text: string, topic: string) =>
  readBasic(text).findings.filter((f) => f.decision === topic).map((f) => f.quote);
const status = (text: string, topic: string) => decision(review(text), topic).status;
const line = (text: string, topic: string) => decision(review(text), topic).briefLine;

describe("maybe, said after the wish", () => {
  it.each([
    "We need a website. Patient login, maybe later.",
    "We need a website. Login later.",
    "We need a website. A chatbot would be nice.",
    "We need a website. Chatbot if budget allows.",
    "We need a website. A blog is optional.",
    "We need a website. Testimonials and a blog, maybe in future.",
    "We need a website. Newsletter (maybe).",
    "We need a website. Live chat, not sure yet.",
  ])("%s", (text) => {
    expect(status(text, "features")).toBe("unclear");
  });

  it("does not spill over to the wish before it", () => {
    const d = decision(review("We need a contact form, maybe a blog."), "features");
    expect(d.status).toBe("confirmed");
    expect(d.briefLine).toBe("contact form");
    expect(d.alsoUnclear.join()).toContain("blog");
    expect(line("We need a contact form. Maybe later we talk about colours.", "features")).toBe("contact form");
  });
});

describe("pages", () => {
  it("does not count one page for each thing as a number of pages", () => {
    expect(quotes("We need 10 pages, with one page for each department.", "pages")).toEqual(["10 pages"]);
    expect(quotes("One page per doctor please", "pages")).toEqual([]);
  });

  it("takes a list of pages whole, and none of it as features", () => {
    const text = "I think 6 pages is enough: Home, Doctors, Services, Gallery, About and Contact.";
    expect(quotes(text, "pages")).toEqual([
      "6 pages",
      "Home, Doctors, Services, Gallery, About and Contact",
    ]);
    expect(quotes(text, "features")).toEqual([]);
    expect(quotes("Pages: Home, Blog, Booking, Contact. Also a gallery.", "features")).toEqual(["gallery"]);
    expect(quotes("Home, Menu, Gallery and Contact are what we need", "pages")).toEqual([
      "Home, Menu, Gallery and Contact",
    ]);
  });

  it("still sees two different numbers as a clash", () => {
    const d = review("6 pages is enough: Home, About, Contact.\nSorry, we need 10 pages, one page for each department.");
    expect(d.openConflicts.map((c) => [c.findingA.quote, c.findingB.quote])).toEqual([["6 pages", "10 pages"]]);
  });
});

describe("money that is not the budget", () => {
  it.each([
    "A consultation costs ₹500, please show that on the site.",
    "Our cakes cost ₹900 and up.",
    "Consultation fee is Rs 500.",
    "Tickets are ₹250 each.",
    "We sell soap at ₹120.",
    "The old site cost us ₹20,000.",
  ])("%s", (text) => {
    expect(quotes(text, "budget")).toEqual([]);
  });

  it("is not brought back by the AI", () => {
    const text = "A consultation costs ₹500, please show that.\nBudget is ₹60,000.";
    const ai = [
      { line: 1, quote: "costs ₹500", decision: "budget", reading: "stated" as const, label: "₹500" },
      { line: 1, quote: "₹500,", decision: "budget", reading: "vague" as const, label: "₹500" },
    ];
    expect(compareReadings(text, readBasic(text).findings, ai).added).toEqual([]);
  });

  it("still finds what the work may cost", () => {
    expect(quotes("The website should cost around ₹50,000, not more.", "budget")).toEqual(["around ₹50,000"]);
    expect(quotes("Budget is ₹60,000, final.", "budget")).toEqual(["₹60,000"]);
    expect(quotes("We can go up to ₹90,000 if the booking works.", "budget")).toEqual(["up to ₹90,000"]);
  });
});

describe("two readers", () => {
  const ai = (quote: string, reading: "stated" | "vague" | "ruled_out") => ({
    line: 1, quote, decision: "features", reading, label: quote,
  });
  it("a careful AI reading turns a firm point into a question", () => {
    const text = "We need live chat and a contact form";
    const { added, doubted } = compareReadings(text, readBasic(text).findings, [ai("live chat", "vague")]);
    expect(added).toEqual([]);
    expect(doubted.map((f) => f.quote)).toEqual(["live chat"]);
  });

  it("but never makes a doubtful point firm", () => {
    const text = "Maybe a blog";
    const basic = readBasic(text).findings;
    expect(basic[0].reading).toBe("vague");
    expect(compareReadings(text, basic, [ai("blog", "stated")])).toEqual({ added: [], doubted: [] });
  });
});

describe("plain ways to say it", () => {
  it.each([
    ["the final yes is from my father, Dr. Subramaniam.", "approver", "Dr. Subramaniam"],
    ["My sister Kavya decides everything.", "approver", "Kavya decides"],
    ["Asha has the final say on the design.", "approver", "Asha has the final say"],
    ["Please look after it for six months.", "post_launch_support", "look after it for six months"],
    ["Patients should be able to book an appointment.", "features", "book an appointment"],
    ["They should get a WhatsApp confirmation.", "features", "WhatsApp confirmation"],
  ])("%s", (text, topic, part) => {
    expect(quotes(text, topic).join(" | ")).toContain(part);
  });
});

describe("the name of a project", () => {
  it("says what it is, not hello", () => {
    expect(titleFrom("Hi! I got your number from Ramesh. We run a small clinic in Coimbatore.\nWe need a new website.")).toBe("Clinic website");
    expect(titleFrom("Hello, we need an online store for our bakery")).toBe("Bakery online store");
    expect(titleFrom("Need a logo for my cafe")).toBe("Cafe logo");
  });

  it("falls back to the first useful words, never cut inside a word", () => {
    expect(titleFrom("Build a modern website quickly")).toBe("Build a modern website quickly");
    expect(titleFrom("Hi there!\nHope you are well.\nCan you redesign our page?")).toBe("Can you redesign our page?");
    expect(titleFrom("Hello")).toBe("Hello");
    expect(titleFrom("  ")).toBe("Untitled request");
    const long = titleFrom("Please make something wonderful for the annual celebration of our neighbourhood association");
    expect(long.length).toBeLessThanOrEqual(52);
    expect(long).toMatch(/\w…$/);
    expect("Please make something wonderful for the annual celebration of our neighbourhood association").toContain(long.slice(0, -1) + " ");
  });
});
