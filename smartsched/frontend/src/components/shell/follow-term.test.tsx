/** M-31: the app follows an opened run to its term, once; L2519: a new browser starts on the term last planned. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Term } from "@/lib/api/schemas";
import { useUiStore } from "@/stores/ui";
import { useActiveTerm, useFollowRunTerm } from "./term-switcher";

const term = (id: number, start: string, over: Partial<Term> = {}): Term => ({ id, code: `T${id}`, name: `T${id}`, kind: "REGULAR", start_date: start, end_date: `${start.slice(0, 4)}-12-31`, week_count: 14, is_active: false, ...over });
const state = vi.hoisted(() => ({ terms: [] as unknown[] }));
vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useTerms: () => ({ data: state.terms, isLoading: false }) }));

beforeEach(() => {
  act(() => useUiStore.getState().setTermId(null));
  state.terms = [term(1, "2001-02-01"), term(2, "2002-02-01"), term(3, "2003-02-01")];
});

describe("the working term", () => {
  it("is the one the server says was planned last, when this browser knows none", () => {
    expect(renderHook(() => useActiveTerm()).result.current.term?.id).toBe(3); // by date
    state.terms = [term(1, "2001-02-01", { is_last_worked: true }), term(2, "2002-02-01"), term(3, "2003-02-01")];
    expect(renderHook(() => useActiveTerm()).result.current.term?.id).toBe(1);
  });

  it("follows an opened run once, and a term picked afterwards stays", () => {
    const view = renderHook(({ run, of }: { run: number | null; of?: number }) => (useFollowRunTerm(run, of), useActiveTerm().term?.id), { initialProps: { run: null } as { run: number | null; of?: number } });
    expect(view.result.current).toBe(3);
    view.rerender({ run: 40, of: 1 });
    expect(view.result.current).toBe(1);
    act(() => useUiStore.getState().setTermId(2));
    view.rerender({ run: 40, of: 1 });
    expect(view.result.current).toBe(2);
    view.rerender({ run: 41, of: 3 });
    expect(view.result.current).toBe(3);
  });

  it("ignores a run of a term this person cannot see", () => {
    const view = renderHook(() => (useFollowRunTerm(7, 99), useActiveTerm().term?.id));
    expect(view.result.current).toBe(3);
  });
});
