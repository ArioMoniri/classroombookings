import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScheduleRun } from "./schemas";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("./endpoints", () => ({ api: { runs: { get } } }));

import { useRun } from "./hooks";
import { withSnap } from "./run-events";

class FakeSource {
  static all: FakeSource[] = [];
  closed = false;
  onerror: (() => void) | null = null;
  on = new Map<string, (e: { data: string }) => void>();
  constructor(public url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(name: string, fn: (e: { data: string }) => void) {
    this.on.set(name, fn);
  }
  send(name: string, data: unknown) {
    act(() => this.on.get(name)?.({ data: JSON.stringify(data) }));
  }
  close() {
    this.closed = true;
  }
}

const run = (over: Partial<ScheduleRun>) => ({ id: 7, status: "RUNNING", progress: 5, ...over }) as ScheduleRun;

beforeEach(() => {
  FakeSource.all = [];
  get.mockReset().mockResolvedValue(run({}));
  vi.stubGlobal("EventSource", FakeSource);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(() => [useRun(7), useRun(7)] as const, { wrapper });
}

describe("run progress over the event stream", () => {
  it("one connection serves every reader; progress comes from the events and the result from a fresh read", async () => {
    const { result, unmount } = mount();
    await waitFor(() => expect(FakeSource.all).toHaveLength(1));
    const es = FakeSource.all[0];
    expect(es.url).toMatch(/\/runs\/7\/events$/);
    es.send("progress", { status: "RUNNING", progress: 41 });
    expect(result.current.map((q) => q.data?.progress)).toEqual([41, 41]);
    get.mockResolvedValue(run({ status: "OPTIMAL", progress: 100 }));
    es.send("done", { status: "OPTIMAL", progress: 100 });
    expect(es.closed).toBe(true);
    await waitFor(() => expect(result.current[0].data?.status).toBe("OPTIMAL"));
    unmount();
  });

  it("polls every second again when the stream drops", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { unmount } = mount();
    await waitFor(() => expect(FakeSource.all).toHaveLength(1));
    FakeSource.all[0].send("status", { status: "RUNNING", progress: 10 });
    const calls = get.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(get.mock.calls.length).toBe(calls);
    act(() => FakeSource.all[0].onerror?.());
    await act(() => vi.advanceTimersByTimeAsync(2500));
    expect(get.mock.calls.length).toBeGreaterThan(calls);
    unmount();
  });

  it("a stale first snapshot never takes the progress back, nor changes a finished run", () => {
    expect(withSnap(run({ progress: 60 }), { status: "QUEUED", progress: 0 })).toMatchObject({ status: "RUNNING", progress: 60 });
    const over = run({ status: "INFEASIBLE", progress: 100 });
    expect(withSnap(over, { status: "RUNNING", progress: 50 })).toBe(over);
  });
});
