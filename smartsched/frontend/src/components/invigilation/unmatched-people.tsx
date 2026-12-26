"use client";
/**
 * Under a plan's pool line: the people the exam list names who are neither an instructor record nor in the pool. Each is
 * linked to a record (the ones that share a name word are offered, never applied) or added to the pool by name; both
 * count from the next run of the plan. The list leaves the page when nobody is left.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { errorText } from "@/lib/api/analytics";
import { ik, invigilationApi, type UnmatchedPeople as Unmatched } from "@/lib/api/invigilation";
import { useI18n } from "@/lib/i18n/provider";

export function UnmatchedPeople({ examRunId }: { examRunId: number }) {
  const { t, n } = useI18n();
  const q = useQuery({ queryKey: ik.unmatched(examRunId), queryFn: () => invigilationApi.unmatched(examRunId), retry: false });
  if (q.isError) return <p className="type-footnote text-label-2">{t("invigilation.unmatched.loadError")}</p>;
  if (!q.data?.total) return null;
  return (
    <details className="group/unmatched overflow-hidden rounded-xl bg-fill-3" data-testid="invig-unmatched">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus) [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 shrink-0 -rotate-90 text-label-3 transition-transform duration-(--dur-fast) group-open/unmatched:rotate-0 motion-reduce:transition-none" aria-hidden />
        <span className="type-callout font-medium text-label-1 tnum">{t("invigilation.unmatched.title", { n: n(q.data.total) })}</span>
      </summary>
      <p className="px-3 pb-2 type-footnote text-label-2">{t("invigilation.unmatched.lead")}</p>
      <ul className="max-h-96 overflow-y-auto">
        {q.data.items.map((x) => (
          <Person key={x.key} person={x} termId={q.data.term_id} />
        ))}
      </ul>
    </details>
  );
}

function Person({ person, termId }: { person: Unmatched["items"][number]; termId: number | null }) {
  const { t, n, locale } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const qc = useQueryClient();
  const [pick, setPick] = useState("");
  const done = (message: string) => {
    toast.success(message);
    void qc.invalidateQueries({ queryKey: ik.all });
  };
  const link = useMutation({
    mutationFn: () => invigilationApi.linkUnmatched({ name: person.name, instructor_id: Number(pick) }),
    onSuccess: () => done(t("invigilation.unmatched.linked", { name: person.name })),
  });
  const add = useMutation({
    mutationFn: () => invigilationApi.createMember({ full_name: person.name, kind: "INSTRUCTOR", term_id: termId }),
    onSuccess: () => done(t("invigilation.unmatched.added", { name: person.name })),
  });
  const busy = link.isPending || add.isPending;
  const error = link.error ?? add.error;
  return (
    <li className="flex flex-col gap-2 px-3 py-2.5 hairline-t" data-testid="invig-unmatched-person">
      <p className="type-callout text-label-1">
        <span className="font-medium">{person.name}</span>
        <span className="block type-footnote text-label-2 tnum">{[t("invigilation.unmatched.exams", { n: person.exams }), person.reason === "ambiguous" ? t("invigilation.unmatched.ambiguous") : null, person.candidates.length ? null : t("invigilation.unmatched.noCandidate")].filter(Boolean).join(" · ")}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {person.candidates.length ? (
          <>
            <NativeSelect className="min-w-0 flex-1 basis-48 pointer-coarse:h-11" aria-label={t("invigilation.unmatched.pick", { name: person.name })} value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">{t("invigilation.unmatched.pickPlaceholder")}</option>
              {person.candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {[c.title, c.name].filter(Boolean).join(" ")}
                </option>
              ))}
            </NativeSelect>
            <Button size="sm" variant="outline" className="pointer-coarse:h-11" disabled={!pick || busy} busy={link.isPending} onClick={() => link.mutate()} data-testid="invig-unmatched-link">
              {t("invigilation.unmatched.link")}
            </Button>
          </>
        ) : null}
        <Button size="sm" variant="ghost" className="pointer-coarse:h-11" disabled={busy} busy={add.isPending} onClick={() => add.mutate()} data-testid="invig-unmatched-add">
          {t("invigilation.unmatched.add")}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="type-footnote text-status-infeasible-fg">
          {errorText(error, lang)}
        </p>
      ) : null}
    </li>
  );
}
