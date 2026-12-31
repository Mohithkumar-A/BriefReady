import { describe, expect, it } from "vitest";
import { review, decision } from "./testing";

/** Quotes found for a decision, grouped by how the rules labelled them. */
function features(text: string, id = "features") {
  const d = review(text).decisions.find((x) => x.id === id);
  const pick = (o: string) =>
    (d?.activeFindings ?? [])
      .filter((e) => e.outcome === o)
      .map((e) => e.finding.quote.toLowerCase())
      .sort();
  return { yes: pick("confirmed"), no: pick("ruled_out"), ask: pick("unclear") };
}

describe("turned-down wishes are never confirmed", () => {
  it.each([
    ["We don't need a blog, online booking, or payments.", ["blog", "online booking", "payments"]],
    ["We don’t need online booking", ["online booking"]],
    ["No, we do not want a contact form, whatsapp button or map", ["contact form", "map", "whatsapp button"]],
    ["We do not need a blog or user login.", ["blog", "user login"]],
    ["Please skip the blog.", ["blog"]],
    ["Booking is not needed", ["booking"]],
    ["A blog and payments are not required.", ["blog", "payments"]],
    ["No longer want online payments", ["online payments"]],
    ["A site without a blog", ["blog"]],
    ["Blog nahi chahiye", ["blog"]],
  ])("%s", (text, expected) => {
    expect(features(text)).toEqual({ yes: [], no: expected, ask: [] });
  });

  it("keeps the wish that follows a refusal", () => {
    expect(features("We don't need online booking right now, just a contact form and WhatsApp button.")).toEqual({
      yes: ["contact form", "whatsapp button"], no: ["online booking"], ask: [],
    });
    expect(features("We don't need a blog, we need online payments.")).toEqual({
      yes: ["online payments"], no: ["blog"], ask: [],
    });
    expect(features("We need a contact form, a blog is not needed.")).toEqual({
      yes: ["contact form"], no: ["blog"], ask: [],
    });
  });

  it("asks when a list could be read either way", () => {
    expect(features("No blog, contact form please").no).toEqual(["blog"]);
    expect(features("We don't want a blog, gallery and contact form").yes).toEqual([]);
  });

  it("does not carry a refusal into an unrelated statement", () => {
    const d = review("There is no blog, budget is ₹40,000. We need 5 pages.");
    expect(decision(d, "budget").status).toBe("confirmed");
    expect(decision(d, "pages").status).toBe("confirmed");
  });

  it("separates what is not wanted from what is", () => {
    const d = review("I am not looking for a website, I need a mobile app");
    expect(decision(d, "deliverable").briefLine).toBe("mobile app");
    expect(d.exclusions.map((x) => x.quote)).toEqual(["website"]);
  });

  it("does not trip over ordinary words", () => {
    expect(decision(review("Online store for yoga mat sellers with checkout"), "deliverable").status).toBe("confirmed");
    expect(features("No problem, we need a contact form")).toMatchObject({ yes: ["contact form"] });
  });
});

describe("maybe is not yes", () => {
  it.each(["Maybe payments later", "Can you add a gallery?", "We are thinking of a blog", "Perhaps a blog or payments"])(
    "%s",
    (text) => {
      expect(features(text).yes).toEqual([]);
      expect(features(text).ask.length).toBeGreaterThan(0);
    }
  );

  it("treats a polite request as a request", () => {
    expect(features("I would like a contact form")).toMatchObject({ yes: ["contact form"] });
    expect(review("I would like to talk about Pricing").decisions.find((d) => d.id === "look_and_feel")?.status).toBe("missing");
  });

  it("still shows a maybe beside settled features", () => {
    const d = decision(review("We need a contact form. Maybe payments later."), "features");
    expect(d.status).toBe("confirmed");
    expect(d.briefLine).toBe("contact form");
    expect(d.alsoUnclear).toEqual(["payments"]);
  });
});

describe("dates, amounts and other jobs", () => {
  it("reads dates in common forms and compares them by day", () => {
    for (const t of ["Launch on 15/01/2027", "Launch by 15th January", "Need it by January 15", "Ready 15 Jan 2027"]) {
      expect(decision(review(t), "deadline").status, t).toBe("confirmed");
    }
    expect(review("Launch 20 Jan.\nWe go live January 20th.").openConflicts).toHaveLength(0);
    expect(review("Launch 20 Jan.\nReady by 25 January.").openConflicts).toHaveLength(1);
  });

  it("does not read page or product counts as dates", () => {
    expect(decision(review("We need 3 marketing pages and 2 decks"), "deadline").status).toBe("missing");
  });

  it("does not take a content date for a second deadline", () => {
    const d = review("Budget is ₹80,000 and launch 20 Jan.\nWe will supply all product photos by 5 Jan.");
    expect(d.openConflicts).toHaveLength(0);
    expect(decision(d, "deadline").status).toBe("confirmed");
  });

  it("knows ₹45,000 and 45k are the same amount", () => {
    expect(review("Budget is ₹45,000.\nSo 45k in total.").openConflicts).toHaveLength(0);
    expect(review("Budget is ₹45,000.\nWe can spend 60k.").openConflicts).toHaveLength(1);
    expect(review("Budget is 40-50k.\nLet us say ₹45,000.").openConflicts).toHaveLength(0);
  });

  it("does not take visitors or delivery fees for a budget", () => {
    expect(decision(review("We get 10k visitors a month"), "budget").status).toBe("missing");
    expect(decision(review("Shipping is flat ₹120 below ₹1,500"), "budget").status).toBe("missing");
  });

  it("recognises jobs that are not websites", () => {
    expect(decision(review("We need a logo and packaging design for our tea brand"), "deliverable").status).toBe("confirmed");
    expect(decision(review("We already have a logo"), "deliverable").status).toBe("missing");
    expect(decision(review("I need a website for my coffee shop"), "deliverable").briefLine).toBe("website");
  });

  it("asks when the same thing is turned down and wanted", () => {
    const d = decision(review("We don't need payments now. For members we need payments."), "features");
    expect(d.status).toBe("unclear");
    expect(d.conflict).toMatchObject({ findingA: { quote: "payments" }, findingB: { quote: "no payments" } });
  });
});
