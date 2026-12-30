import { describe, expect, it } from "vitest";
import { withoutNew } from "./project";
import { Choice } from "./schema";

const line = (id: string, decision: string, text: string): Choice => ({
  id,
  type: "edit_brief_line",
  decision,
  text,
  createdAt: "2026-12-30T10:00:00.000Z",
});

describe("undo", () => {
  const before = [line("1", "budget", "80,000"), line("2", "pages", "5 pages")];
  const known = new Set(before.map((c) => c.id));

  it("takes back only the newest answer and brings the earlier one back", () => {
    expect(withoutNew([...before, line("3", "pages", "8 pages")], known, "pages")).toEqual(before);
  });

  it("keeps what was decided about other topics in the meantime", () => {
    const other = line("4", "deadline", "31 January");
    const now = [...before, line("3", "pages", "8 pages"), other];
    expect(withoutNew(now, known, "pages")).toEqual([...before, other]);
  });
});
