import { describe, expect, it } from "vitest";
import { sketchesFor } from "./sketches";
import { acceptableWording } from "./wording";

describe("questions reworded by AI", () => {
  const original = 'You mentioned "around ₹45,000". What budget range are you working within?';
  const ok = (next: string) => acceptableWording(original, ["around ₹45,000"], next);

  it("are used when they ask the same thing in friendlier words", () => {
    expect(ok("You said “around ₹45,000”. What is the least and most you could spend?")).toBe(true);
    expect(acceptableWording("Who has the final say and approves the work?", [], "Who gives the final OK?")).toBe(false);
    expect(acceptableWording("Who has the final say and approves the work?", [], "Who will say the final yes?")).toBe(true);
  });

  it("are refused when they add, drop or change something", () => {
    for (const bad of [
      "What budget range are you working within?",
      'You mentioned "around ₹45,000". Is ₹60,000 fine?',
      'You mentioned "around ₹45,000". Have you asked Razorpay about it?',
      'You mentioned "around ₹45,000". We recommend more, is that fine?',
      'You mentioned "around ₹45,000". See www.example.com?',
      'You mentioned "around ₹45,000". Tell us your budget.',
      `You mentioned "around ₹45,000". ${"Really ".repeat(40)}?`,
      "",
    ]) {
      expect(ok(bad), bad).toBe(false);
    }
  });
});

describe("a choice in a question", () => {
  const original = "After it is finished, do you need ongoing changes, upkeep, or a short training session?";
  it("is never dropped", () => {
    expect(acceptableWording(original, [], "Do you need help after it's done?")).toBe(false);
    expect(
      acceptableWording(original, [], "Once it is done, would you like regular changes, upkeep, or a short training?")
    ).toBe(true);
  });
});

describe("sketches that suit the project", () => {
  it("follow the kind of project", () => {
    expect(sketchesFor(["Website for our dental clinic"]).ids[0]).toBe("booking");
    expect(sketchesFor(["An online store for mugs"]).ids[0]).toBe("catalogue");
    expect(sketchesFor(["I am a wedding photographer"]).ids).toContain("story");
    expect(sketchesFor(["Site for our cafe in Madurai"]).label).toBe("a restaurant or cafe");
    expect(sketchesFor(["Build a modern website quickly"])).toEqual({
      ids: ["editorial", "showcase", "conversion"], label: null,
    });
  });

  it("ignore what the client does not want", () => {
    const text = "A website for my law office. We don't need online booking.";
    expect(sketchesFor([text]).ids[0]).toBe("booking");
    expect(sketchesFor([text], ["online booking"]).label).toBeNull();
  });

  it("are always three different ones", () => {
    for (const t of ["clinic", "online store", "portfolio", "restaurant", "saas", "yoga classes", "x"]) {
      expect(new Set(sketchesFor([t]).ids).size).toBe(3);
    }
  });
});
