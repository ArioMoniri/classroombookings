/**
 * Live run progress: server-sent events of `GET /runs/{id}/events` (status, progress, done). Every component that
 * shows the same run shares one connection; a stream that fails or drops reports `live: false` and the run query goes
 * back to polling.
 */
import { useEffect, useState } from "react";
import { buildUrl } from "./client";

export type RunSnap = { status?: string; progress?: number; phase?: string | null };
type Listener = { snap: (s: RunSnap) => void; live: (v: boolean) => void; done: () => void };
type Shared = { es: EventSource; live: boolean; listeners: Set<Listener> };

const streams = new Map<number, Shared>();

function connect(id: number): Shared {
  const es = new EventSource(buildUrl(`/runs/${id}/events`));
  const s: Shared = { es, live: false, listeners: new Set() };
  const setLive = (v: boolean) => {
    if (s.live === v) return;
    s.live = v;
    s.listeners.forEach((l) => l.live(v));
  };
  const end = () => {
    es.close();
    if (streams.get(id) === s) streams.delete(id);
    setLive(false);
  };
  const onSnap = (e: Event) => {
    // live only once an event came through: a proxy that holds the stream back keeps the polling
    setLive(true);
    try {
      const snap = JSON.parse((e as MessageEvent<string>).data) as RunSnap;
      s.listeners.forEach((l) => l.snap(snap));
    } catch {
      /* a malformed event is skipped; the slow refresh covers it */
    }
  };
  es.addEventListener("status", onSnap);
  es.addEventListener("progress", onSnap);
  es.addEventListener("done", () => {
    end();
    s.listeners.forEach((l) => l.done());
  });
  es.onerror = end;
  streams.set(id, s);
  return s;
}

/** Follows run `id` while it is set; returns whether the stream is delivering. */
export function useRunEvents(id: number | null, on: { snap: (s: RunSnap) => void; done: () => void }): boolean {
  const [live, setLive] = useState(false);
  const { snap, done } = on;
  useEffect(() => {
    if (id === null || typeof EventSource === "undefined") return;
    const s = streams.get(id) ?? connect(id);
    const l: Listener = { snap, done, live: setLive };
    s.listeners.add(l);
    if (s.live) queueMicrotask(() => s.listeners.has(l) && setLive(s.live));
    return () => {
      s.listeners.delete(l);
      setLive(false);
      if (s.listeners.size) return;
      s.es.close();
      if (streams.get(id) === s) streams.delete(id);
    };
  }, [id, snap, done]);
  return live;
}

/** The run with a snapshot applied. The queue's first snapshot can still say "queued, 0 %" while the stored run is
 * ahead, so progress and status only go forward; the end result comes from a fresh read of the run. */
export function withSnap<R extends { status: string; progress: number }>(run: R, s: RunSnap): R {
  if (run.status !== "QUEUED" && run.status !== "RUNNING") return run;
  const status = s.status === "RUNNING" ? "RUNNING" : run.status;
  const progress = Math.min(99, Math.max(run.progress, Math.round(s.progress ?? 0)));
  return status === run.status && progress === run.progress ? run : { ...run, status, progress };
}
