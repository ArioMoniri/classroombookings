import type { ScheduleRun } from "@/lib/api/schemas";

const IMPORTED = new Set(["GRID_IMPORT", "COUNCIL_BASELINE"]);

/** An uploaded timetable rather than a solver run. The server names the source; a run made from the board takes its
 * params over, but it has a parent and the solver's stats. An uploaded timetable is checked too, so it can have a list
 * of findings: only a run without a source is judged by the lack of one. */
export function isImportBoard(r: ScheduleRun): boolean {
  if (r.stats.solver !== undefined || r.stats.events !== undefined) return false;
  if (r.params.source) return IMPORTED.has(r.params.source) && r.parent_run_id === null;
  return r.prompt_text === null && r.diagnosis.length === 0;
}
