import { describe, expect, it } from "vitest";
import { arrowPath, Box, coverPath, placeNote, TOURS } from "./tour";

const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("the walkthrough", () => {
  const note = { width: 336, height: 170 };
  const views = [
    { width: 1278, height: 618 },
    { width: 1920, height: 930 },
    { width: 820, height: 1180 },
    { width: 390, height: 844 },
  ];

  it("keeps the note on the screen and off the part it explains", () => {
    for (const view of views) {
      for (let x = 4; x < view.width - 60; x += 97) {
        for (let y = 56; y < view.height - 40; y += 61) {
          for (const [w, h] of [[60, 40], [300, 120], [view.width - 20, 60], [view.width - 20, view.height]]) {
            const part = { left: x, top: y, right: Math.min(x + w, view.width - 4), bottom: Math.min(y + h, view.height - 4) };
            const { side, left, top, hole, tucked } = placeNote(part, note, view, (x + y) % 2 === 0);
            const box = { left, top, right: left + note.width, bottom: top + note.height };
            expect(box.left >= 0 && box.top >= 0 && box.right <= view.width && box.bottom <= view.height).toBe(true);
            if (side !== "over" && !tucked) expect(overlap(box, hole)).toBe(false);
          }
        }
      }
    }
  });

  it("shows the beginning of a part that fills the screen", () => {
    const part = { left: 10, top: 60, right: 380, bottom: 840 };
    const spot = placeNote(part, note, { width: 390, height: 844 });
    expect(spot.side).toBe("below");
    expect(spot.hole.top).toBe(60);
    expect(spot.hole.bottom).toBeLessThan(spot.top);
  });

  it("draws the window with the same parts every time, so it can glide", () => {
    const shape = (b: Box) => coverPath(b, { width: 800, height: 600 }).replace(/-?[\d.]+/g, "#");
    expect(shape({ left: 0, top: 0, right: 5, bottom: 5 })).toBe(shape({ left: 90, top: 80, right: 700, bottom: 300 }));
    expect(arrowPath("below", { left: 90, top: 80, right: 200, bottom: 120 }, { left: 60, top: 180, ...note })).not.toMatch(/NaN/);
  });

  it("draws the arrow outside a part that lies below a note beside it", () => {
    const path = arrowPath("right", { left: 270, top: 470, right: 1000, bottom: 560 }, { left: 930, top: 117, ...note });
    const xs = path.match(/^M(\S+) \S+ Q(\S+) \S+ (\S+)/)!.slice(1).map(Number);
    for (const x of xs) expect(x).toBeGreaterThan(1000);
  });

  it("explains every screen in short notes", () => {
    for (const { steps } of Object.values(TOURS)) {
      expect(steps.length).toBeLessThanOrEqual(7);
      for (const s of steps) {
        for (const text of [s.text ?? "", ...(s.pair ?? []).map((p) => p.text)]) expect(text.split(" ").length).toBeLessThanOrEqual(36);
      }
    }
  });
});
