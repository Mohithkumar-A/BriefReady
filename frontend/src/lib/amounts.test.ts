import { describe, expect, it } from "vitest";
import { extractFindingsLocally } from "./analyzer";
import { amountOf, isReversedRange, todayIso, withCurrency } from "./answers";
import { sensitiveNotice } from "./rules";

const budgets = (text: string) =>
  extractFindingsLocally(text).filter((f) => f.decision === "budget").map((f) => f.quote);

describe("typed amounts", () => {
  it("reads numbers and common short forms, and nothing else", () => {
    expect(amountOf("30,000")).toBe(30000);
    expect(amountOf("60k")).toBe(60000);
    expect(amountOf("1.5 lakh")).toBe(150000);
    for (const bad of ["abc", "", "-5", "12 apples", "1e5"]) expect(amountOf(bad)).toBeNull();
  });

  it("adds ₹ only when no currency was named", () => {
    expect(withCurrency("45,000")).toBe("₹45,000");
    for (const own of ["AUD 5000", "$500", "5000 dollars", "Rs 900"]) {
      expect(withCurrency(own)).toBe(own);
    }
  });

  it("notices a range the wrong way round", () => {
    expect(isReversedRange("60k", "20,000")).toBe(true);
    expect(isReversedRange("60", "20 dollars")).toBe(true);
    expect(isReversedRange("20,000", "1 lakh")).toBe(false);
  });

  it("uses the date where the person is", () => {
    expect(todayIso(new Date(2027, 0, 1, 0, 30))).toBe("2027-01-01");
  });
});

describe("a budget in plain words", () => {
  it("is found with the currency after it, or with none", () => {
    expect(budgets("Budget is 60000 rupees")).toEqual(["60000 rupees"]);
    expect(budgets("My budget is 70000.")).toEqual(["70000"]);
    expect(budgets("We can spend up to 45,000 on this")).toEqual(["45,000"]);
    expect(budgets("around 40,000 to 60,000 rupees")).toHaveLength(1);
  });

  it("is not invented from years, visitors or phone numbers", () => {
    expect(budgets("Our budget year is 2027")).toEqual([]);
    expect(budgets("We get 50000 visitors a month")).toEqual([]);
    expect(budgets("Call me on 9876543210")).toEqual([]);
  });
});

describe("warnings about private details", () => {
  it("read as a sentence", () => {
    expect(sensitiveNotice(["a password"])).toBe(
      "This looks like it contains a password. Remove it before you continue."
    );
    expect(sensitiveNotice(["a password", "a one-time code"])).toContain(
      "a password and a one-time code"
    );
  });
});
