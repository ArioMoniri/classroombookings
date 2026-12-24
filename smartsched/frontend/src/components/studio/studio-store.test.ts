import { describe, expect, it } from "vitest";
import { countHardness, createStudioStore } from "./studio-store";

const rule = (id: number, hardness: "hard" | "soft", inPlay = true) => ({ rule: { id }, hardness, inPlay });

describe("rules counter with a rule being added (#73)", () => {
  it("counts a pending rule until the fetched list has it, then once only", () => {
    const store = createStudioStore();
    expect(countHardness([rule(1, "soft")], store.getState().pendingRules)).toEqual({ must: 0, tryTo: 1 });
    store.getState().addPending({ key: "p1", hardness: "hard" });
    // optimistic: the add counts before the refetch
    expect(countHardness([rule(1, "soft")], store.getState().pendingRules)).toEqual({ must: 1, tryTo: 1 });
    store.getState().setPendingId("p1", 7);
    // the refetch answered with the created rule: no double count
    expect(countHardness([rule(1, "soft"), rule(7, "hard")], store.getState().pendingRules)).toEqual({ must: 1, tryTo: 1 });
    store.getState().removePending("p1");
    expect(store.getState().pendingRules).toEqual([]);
  });

  it("a failed add is removed and rules that are off are not counted", () => {
    const store = createStudioStore();
    store.getState().addPending({ key: "p1", hardness: "soft" });
    store.getState().removePending("p1");
    expect(countHardness([rule(1, "hard", false)], store.getState().pendingRules)).toEqual({ must: 0, tryTo: 0 });
  });
});
