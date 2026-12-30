// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { htmlToMarkdown, sanitizeHtml } from "./html";
import { mergeImported, parseWorkspace } from "./storage";
import { makeProject } from "./testing";
import { WorkspaceStore } from "./schema";
import { DAMAGED_KEY, STORAGE_KEY, workspace } from "./workspace";

const box = (...ids: string[]): WorkspaceStore => ({
  version: 1,
  activeProjectId: ids[0] ?? null,
  projects: ids.map((id) => ({ ...makeProject("Need 5 pages"), id, title: id })),
});

beforeEach(() => {
  localStorage.clear();
  workspace.reset();
});

describe("opening a saved file", () => {
  it("adds to the projects already here", () => {
    const { store, added } = mergeImported(box("A", "B", "C"), box("Z"));
    expect(store.projects.map((p) => p.id).sort()).toEqual(["A", "B", "C", "Z"]);
    expect(store.activeProjectId).toBe("Z");
    expect(added).toBe(1);
  });

  it("keeps both versions of a changed project and skips an identical one", () => {
    const newer = box("A");
    newer.projects[0].updatedAt = "2027-01-01T00:00:00.000Z";
    expect(mergeImported(box("A"), newer).store.projects).toHaveLength(2);
    expect(mergeImported(box("A"), box("A")).added).toBe(0);
  });

  it("removes anything that could run", () => {
    const bad = box("X");
    bad.projects[0].briefSummary = 'Hi<img src=x onerror="boom()"><b onclick="boom()">there</b><script>boom()</script>';
    const [p] = mergeImported(box(), bad).store.projects;
    expect(p.briefSummary).toBe("Hi<b>there</b>");
  });
});

describe("damaged saved work", () => {
  it("is moved aside, survives a reload, and is dropped only on request", () => {
    localStorage.setItem(STORAGE_KEY, '{"version":1,"projects":[{"broken');
    expect(workspace.getSnapshot().damagedRaw).toContain("broken");
    workspace.update((s) => ({ ...s, ...box("New") }));
    workspace.reset();
    const again = workspace.getSnapshot();
    expect(again.damagedRaw).toContain("broken");
    expect(again.store.projects[0].id).toBe("New");
    workspace.dismissDamaged();
    expect(localStorage.getItem(DAMAGED_KEY)).toBeNull();
  });

  it("does not take the good projects down with it", () => {
    const store = box("Good", "Bad");
    const raw = JSON.stringify(store).replace('"title":"Bad"', '"title":42');
    const parsed = parseWorkspace(raw);
    expect(parsed.damaged).toBe(true);
    expect(parsed.store.projects.map((p) => p.id)).toEqual(["Good"]);
  });

  it("is never written over when it cannot be moved aside", () => {
    localStorage.setItem(STORAGE_KEY, "damaged");
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k, v) {
      if (k === DAMAGED_KEY) throw new Error("full");
      real.call(this, k, v);
    });
    workspace.getSnapshot();
    workspace.update(() => box("New"));
    expect(localStorage.getItem(STORAGE_KEY)).toBe("damaged");
    expect(workspace.getSnapshot().saveFailed).toBe(true);
    spy.mockRestore();
  });
});

describe("two tabs", () => {
  it("builds on what another tab saved instead of overwriting it", () => {
    workspace.update(() => box("A"));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(box("A", "FromOtherTab")));
    workspace.update((s) => ({ ...s, activeProjectId: null }));
    expect(workspace.getSnapshot().store.projects.map((p) => p.id)).toEqual(["A", "FromOtherTab"]);
  });
});

describe("formatted text", () => {
  it("copies as tidy lines", () => {
    expect(htmlToMarkdown("<div>One <b>bold</b> line</div><div>Two</div><ul><li>a</li><li>b</li></ul>")).toBe(
      "One **bold** line\nTwo\n- a\n- b"
    );
    expect(htmlToMarkdown("<ol><li>a</li><li>b</li></ol>")).toBe("1. a\n2. b");
  });

  it("keeps formatting and drops attributes", () => {
    expect(sanitizeHtml('<p style="x"><a href="javascript:1">hi</a> <em class="y">you</em></p>')).toBe("<p>hi <em>you</em></p>");
  });
});
