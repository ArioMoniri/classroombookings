import type { MessageKey } from "@/lib/i18n";

/**
 * A run's own name for the reader. The board importer and the intake store an English label that the next upload is
 * matched on ("Grid import: final.xlsx"), so it is worded only here (FL-R18-ADM-002). A name a person typed stays as it is.
 */
export function runName<K extends string = MessageKey>(label: string | null | undefined, t: (key: K, vars?: Record<string, string | number>) => string): string {
  const text = label?.trim() ?? "";
  const file = /^Grid import: (.+)$/.exec(text)?.[1];
  if (file) return t("runs.importedFile" as K, { file });
  // a copy of the published plan with a forced edit (backend run_copy.draft_label; before #443 it began with "Taslak:",
  // also after it was published)
  const edited = /^(?:Taslak: yayındaki plan #(\d+) için|#(\d+) planında) zorunlu düzenleme$/.exec(text);
  if (edited) return t("runs.forcedEdit" as K, { id: (edited[1] ?? edited[2])! });
  return text === "Baseline: imported schedule" ? t("runs.importedSchedule" as K) : text;
}
