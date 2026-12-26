/** The published weekly board's cells ↔ rows of the planning list (`/runs/{id}/board-links`). */
import { z } from "zod";
import { request } from "./client";

const Slot = { day: z.number().nullable().optional(), room_codes: z.array(z.string()).default([]), weeks: z.array(z.number()).default([]) };
export const BoardLinks = z.object({
  cells: z.array(z.object({ ...Slot, label: z.string(), start_period: z.number(), end_period: z.number(), request_id: z.number().nullable().optional() })),
  code: z.string(),
  /** a planner set the link (not the automatic match) */
  manual: z.boolean().default(false),
  options: z.array(z.object({ ...Slot, request_id: z.number(), label: z.string(), start_period: z.number().nullable().optional(), end_period: z.number().nullable().optional(), source_row: z.number().nullable().optional() })),
});
export type BoardLinks = z.infer<typeof BoardLinks>;

export const boardLinksApi = {
  get: (runId: number, ids: readonly number[], code: string) => request(`/runs/${runId}/board-links`, { query: { assignment_ids: ids.join(","), code: code || undefined }, schema: BoardLinks, silent: true }),
  /** `requestId: null` gives the cells back to the automatic match */
  link: (runId: number, ids: readonly number[], requestId: number | null) => request(`/runs/${runId}/board-links`, { method: "POST", body: { assignment_ids: ids, request_id: requestId }, schema: z.object({ linked: z.number() }), silent: true }),
};
