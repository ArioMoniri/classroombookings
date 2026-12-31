"use client";
/**
 * Kurulum › Planlama ayarları › Çözücü (`/admin/planning#solver`; IA lane C, docs/design/v3/ia-simplify-2026-12.md §3.3).
 * Formerly Ayarlar › Çözücü (`/settings?tab=solver`, redirected). PUT /settings needs planning.admin or setup.settings.
 */
import { useState } from "react";
import { toast } from "sonner";
import { SettlingCard } from "@/components/common/settle-stack";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useSettings, useUpdateSettings } from "@/lib/api/hooks";
import type { Settings } from "@/lib/api/schemas";
import { useI18n } from "@/lib/i18n/provider";

export const WEIGHT_KINDS = ["room_preference", "building_preference", "min_capacity_waste", "same_room_across_weeks", "stability", "exam_gap"] as const;
/** The solver's own defaults (backend app/solver/weights.py DEFAULT_WEIGHTS): what a run uses when the organisation
 *  saved nothing (round-2 T-R2-29, R2-M-14: every slider read 0 while the runs scored with these). */
export const SOLVER_DEFAULT_WEIGHTS: Record<(typeof WEIGHT_KINDS)[number], number> = { room_preference: 10, building_preference: 5, min_capacity_waste: 1, same_room_across_weeks: 8, stability: 1, exam_gap: 10 };

export function SolverCard() {
  const { t } = useI18n();
  const settings = useSettings();
  // 9 rows: the three numbers and the six weights
  if (settings.isLoading) return <SettlingCard title={t("settings.solver")} rows={9} data-testid="solver-loading" />;
  if (!settings.data) return null;
  return <SolverForm key={settings.dataUpdatedAt} initial={settings.data} />;
}

function SolverForm({ initial }: { initial: Settings }) {
  const { t, locale } = useI18n();
  const update = useUpdateSettings();
  const saved = initial.default_weights ?? {};
  const [form, setForm] = useState({ time: initial.solver_default_time_limit, workers: initial.solver_default_workers, seed: initial.solver_default_seed, weights: { ...saved } });
  // an unsaved weight shows the solver's default (and says so) instead of 0
  const shown = (k: (typeof WEIGHT_KINDS)[number]) => form.weights[k] ?? SOLVER_DEFAULT_WEIGHTS[k];
  const save = async () => {
    await update.mutateAsync({ solver_default_time_limit: form.time, solver_default_workers: form.workers, solver_default_seed: form.seed, default_weights: form.weights });
    toast.success(t("settings.saved"));
  };
  return (
    <Card>
      <CardHeader><CardTitle>{t("settings.solver")}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1"><Label htmlFor="s-time">{t("settings.timeLimit")}</Label><Input id="s-time" type="number" min={10} max={900} value={form.time} onChange={(e) => setForm({ ...form, time: Number(e.target.value) })} /></div>
          <div className="grid gap-1"><Label htmlFor="s-workers">{t("settings.workers")}</Label><Input id="s-workers" type="number" min={1} max={16} value={form.workers} onChange={(e) => setForm({ ...form, workers: Number(e.target.value) })} /></div>
          <div className="grid gap-1"><Label htmlFor="s-seed">{t("settings.seed")}</Label><Input id="s-seed" type="number" value={form.seed} onChange={(e) => setForm({ ...form, seed: Number(e.target.value) })} /></div>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">{t("settings.weights")}</p>
          {/* touch: the slider's hidden range input inherits 16 px and sits in a 44 px label row (M-02 / M-03) */}
          <table className="w-full text-sm pointer-coarse:text-base" data-testid="solver-weights">
            <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="text-left font-medium">{t("runs.constraints")}</th><th scope="col" className="w-48 text-left font-medium">{locale === "tr" ? "Ağırlık" : "Weight"}</th></tr></thead>
            <tbody>
              {WEIGHT_KINDS.map((k) => (
                <tr key={k}>
                  <th scope="row" className="py-1.5 text-left font-normal">{t(`generate.weight.${k}`)}</th>
                  <td className="py-1.5">
                    <label className="flex items-center gap-2 pointer-coarse:min-h-11">
                      <Slider min={0} max={10} step={1} value={[shown(k)]} onValueChange={(v) => setForm({ ...form, weights: { ...form.weights, [k]: Array.isArray(v) ? v[0] : v } })} aria-label={t(`generate.weight.${k}`)} className="w-32" />
                      <span className="w-5 font-mono text-xs tabular-nums" data-testid={`weight-${k}`}>{shown(k)}</span>
                      {form.weights[k] === undefined ? <span className="type-caption text-label-3">{locale === "tr" ? "varsayılan" : "default"}</span> : null}
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* touch: 44 px save (size sm is 36 on coarse pointers); the three number fields are md = 44 px / 16 px there */}
        {/* phones (round-3 R3-S-06, MOBILE M-05): the save is a capsule above the tab bar, in thumb reach at every scroll;
            the card keeps room for it at the end */}
        <div className="max-sm:pointer-events-none max-sm:fixed max-sm:inset-x-0 max-sm:bottom-[calc(5.25rem+env(safe-area-inset-bottom))] max-sm:z-30 max-sm:flex max-sm:justify-end max-sm:px-4" data-testid="solver-save-row">
          <div className="max-sm:pointer-events-auto max-sm:rounded-full max-sm:bg-(--mat-thick-solid) max-sm:p-1 max-sm:shadow-elev-3 max-sm:edge-hairline">
            <Button size="sm" className="pointer-coarse:h-11 max-sm:rounded-full max-sm:px-6" onClick={() => void save()} disabled={update.isPending} data-testid="save-solver">{t("common.save")}</Button>
          </div>
        </div>
        <div aria-hidden className="h-14 sm:hidden" />
      </CardContent>
    </Card>
  );
}
