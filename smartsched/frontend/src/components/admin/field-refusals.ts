"use client";
/**
 * FL-R17-ADM-001: a name or a code the server refuses ("Kodda < ve > kullanılamaz.") is said under its own field, not in
 * a line at the end of the form, and the focus goes to that field. `ids` are the fields this form has, by the name the
 * server uses: field → id of the control.
 *
 *   const refused = useFieldRefusals({ code: "rm-new-code" });
 *   onError: (e) => { if (!refused.take(e)) setError(…) }
 *   <form onInput={refused.clear}> <Field htmlFor="rm-new-code" error={refused.at.code}> <Input {...refused.input("code")} />
 */
import { useCallback, useState } from "react";
import { validationIssues } from "@/lib/api/error-text";
import { useI18n } from "@/lib/i18n/provider";

export function useFieldRefusals<F extends string>(ids: Record<F, string>) {
  const { locale } = useI18n();
  const [at, setAt] = useState<Partial<Record<F, string>>>({});
  /** Keeps the sentences of the refused fields; false when the refusal names no field of this form (or others as well). */
  const take = (e: unknown): boolean => {
    const issues = validationIssues(e, locale);
    const mine = issues.filter((i): i is typeof i & { field: F } => i.field !== null && i.field in ids);
    setAt(Object.fromEntries(mine.map((i) => [i.field, i.text])) as Partial<Record<F, string>>);
    const first = mine[0]?.field;
    if (first) document.getElementById(ids[first])?.focus();
    return mine.length > 0 && mine.length === issues.length;
  };
  /** What the form itself refuses: the sentence under the field, and the focus in it. */
  const say = (field: F, text: string) => {
    setAt({ [field]: text } as Partial<Record<F, string>>);
    document.getElementById(ids[field])?.focus();
  };
  /** the person is correcting it: the old sentence goes */
  const clear = useCallback(() => setAt((now) => (Object.keys(now).length ? {} : now)), []);
  const input = (field: F) => ({
    id: ids[field],
    "aria-invalid": at[field] ? (true as const) : undefined,
    "aria-describedby": at[field] ? `${ids[field]}-error` : undefined,
  });
  return { at, take, say, clear, input };
}
