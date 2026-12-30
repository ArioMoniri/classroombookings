/** L181: the Studio's undo survives a reload. A step is kept as data, per person, term and kind, in this tab. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import { keepHistory, readHistory, runOps, type Op, type RuleBody } from "./studio-history";
import { createStudioStore, type HistoryEntry, type StudioStore } from "./studio-store";

const WHO = "4:7:COURSE";
const entry = (store: StudioStore, label: string, undo: Op[], redo?: Op[]): HistoryEntry => ({ label, undo: () => runOps(store, undo), redo: redo ? () => runOps(store, redo) : undefined, ops: { undo, redo } });
/** what the provider does after F5 */
const reload = (store: StudioStore) => {
  keepHistory(WHO, store);
  const fresh = createStudioStore();
  const kept = readHistory(WHO);
  if (kept) fresh.setState({ past: kept.past.map((e) => entry(fresh, e.label, e.undo, e.redo)), future: kept.future.map((e) => entry(fresh, e.label, e.undo, e.redo)), ruleIds: kept.ruleIds });
  return fresh;
};
const body = { term_id: 7, run_id: null, kind: "no_day", params: {}, hardness: "soft", weight: 5, source: "ADMIN", nl_text: null, enabled: true } as RuleBody;

beforeEach(() => {
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("studio undo after a reload", () => {
  it("undoes and redoes a draft change in the new page", async () => {
    const a = createStudioStore();
    a.getState().dispatch({ type: "exclude", ids: [3, 4] });
    a.getState().record(entry(a, "Dışarıda", [{ type: "include", ids: [3, 4] }], [{ type: "exclude", ids: [3, 4] }]));
    const b = reload(a);
    b.getState().dispatch({ type: "setExcluded", ids: [3, 4] }); // the server draft holds the change
    expect(await b.getState().undo()).toBe("Dışarıda");
    expect(b.getState().studio.local.excluded).toEqual([]);
    const c = reload(b); // and after another reload the redo is still there
    expect(await c.getState().redo()).toBe("Dışarıda");
    expect(c.getState().studio.local.excluded).toEqual([3, 4]);
  });

  it("a rule made again gets a new id, and older steps about it still find it", async () => {
    vi.spyOn(api.constraints, "create").mockResolvedValue({ ...body, id: 90 } as never);
    const remove = vi.spyOn(api.constraints, "remove").mockResolvedValue(undefined as never);
    const a = createStudioStore();
    a.getState().record(entry(a, "Eklendi", [{ type: "dropRules", ids: [12] }], [{ type: "addRule", id: 12, body }]));
    a.getState().record(entry(a, "Silindi", [{ type: "addRule", id: 12, body }], [{ type: "dropRules", ids: [12] }]));
    const b = reload(a);
    await b.getState().undo();
    await reload(b).getState().undo();
    expect(remove.mock.calls).toEqual([[90]]);
  });

  it("a step that cannot be redone after the reload is undone and leaves no redo", async () => {
    vi.spyOn(api.constraints, "remove").mockResolvedValue(undefined as never);
    const a = createStudioStore();
    a.getState().record(entry(a, "Kopyalandı", [{ type: "dropRules", ids: [1, 2] }]));
    const b = reload(a);
    expect(await b.getState().undo()).toBe("Kopyalandı");
    expect(b.getState().future).toEqual([]);
    expect(await b.getState().redo()).toBeNull();
  });

  it("keeps nothing older than a step it cannot tell, and nothing for another person", () => {
    const a = createStudioStore();
    a.getState().record(entry(a, "1", [{ type: "include", ids: [1] }]));
    a.getState().record({ label: "2", undo: () => undefined });
    a.getState().record(entry(a, "3", [{ type: "include", ids: [3] }]));
    expect(reload(a).getState().past.map((e) => e.label)).toEqual(["3"]);
    expect(readHistory("5:7:COURSE")).toBeNull();
  });

  it("is dropped when the draft was changed elsewhere meanwhile", () => {
    const a = createStudioStore();
    a.setState((s) => ({ studio: { ...s.studio, server: { version: 5 } as never } }));
    a.getState().record(entry(a, "1", [{ type: "include", ids: [1] }]));
    keepHistory(WHO, a);
    expect(readHistory(WHO, 5)?.past).toHaveLength(1);
    expect(readHistory(WHO, 6)).toBeNull();
  });

  it("a class the server refuses is an error, not a silent undo", async () => {
    vi.spyOn(api.studio, "bulkEdit").mockResolvedValue({ rows: [], results: [{ id: 1, ok: false, errors: ["dolu"], warnings: [] }] } as never);
    await expect(runOps(createStudioStore(), [{ type: "classes", items: [{ id: 1, patch: {} }] }])).rejects.toThrow("dolu");
  });
});
